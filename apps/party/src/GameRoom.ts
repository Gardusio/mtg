// The GameRoom Durable Object — one per room code, the authority for a lobby+game (architecture §4).
// It is a THIN shell over the pure engine: parse/validate intents, persist on every mutation, and
// push a PER-CONNECTION redacted view. It never builds a single shared payload and never enforces a rule.

import { Server, type Connection, type ConnectionContext } from "partyserver";
import {
  ErrorCode,
  IntentSchema,
  type ErrorCode as ErrorCodeType,
  type RoomState,
} from "@mtg/shared";
import {
  applyIntent,
  completeReveal,
  freshRoom,
  handleJoin,
  rescheduleGrace,
  sweepDisconnected,
} from "./engine";
import { viewFor } from "./redact";
import { makeRng, type Rng } from "./rng";

/** Per-connection state, persisted in the WebSocket attachment so it survives hibernation. */
interface ConnState {
  session: string;
  playerId: string | null;
}

export interface Env {
  GameRoom: DurableObjectNamespace;
}

const ERROR_MESSAGES: Record<string, string> = {
  [ErrorCode.INVALID_INTENT]: "Invalid request.",
  [ErrorCode.ROOM_NOT_FOUND]: "Lobby not found.",
  [ErrorCode.ROOM_CODE_TAKEN]: "That lobby code is taken — try again.",
  [ErrorCode.ROOM_FULL]: "This lobby is full.",
  [ErrorCode.GAME_STARTED]: "The game has already started.",
  [ErrorCode.USERNAME_TAKEN]: "That name is already taken in this lobby.",
  [ErrorCode.USERNAME_INVALID]: "Please enter a valid name (1–20 characters).",
  [ErrorCode.NOT_SEATED]: "Join the lobby first.",
  [ErrorCode.NOT_HOST]: "Only the host can start the game.",
  [ErrorCode.NOT_OPEN]: "The lobby is no longer open.",
  [ErrorCode.NOT_ALL_READY]: "Everyone must be ready to start.",
  [ErrorCode.NO_PLAYERS_READY]: "At least one player must be ready.",
  [ErrorCode.NO_DECK]: "Load a deck with a commander first.",
  [ErrorCode.PERMISSION_DENIED]: "You can't do that.",
};

function errorMessage(code: ErrorCodeType | undefined): string {
  return (code && ERROR_MESSAGES[code]) || "Something went wrong.";
}

function connState(connection: Connection): ConnState | null {
  return connection.state as ConnState | null;
}

export class GameRoom extends Server<Env> {
  // Evict idle rooms from memory while keeping connections open; onStart rehydrates from storage.
  static options = { hibernate: true };

  state: RoomState = freshRoom("");
  private readonly rng: Rng = makeRng();

  async onStart(): Promise<void> {
    const stored = await this.ctx.storage.get<RoomState>("state");
    this.state = stored ?? freshRoom(this.name);
    if (!this.state.code) this.state.code = this.name;
    await this.armAlarm();
  }

  async onConnect(connection: Connection, ctx: ConnectionContext): Promise<void> {
    const session = new URL(ctx.request.url).searchParams.get("session") ?? "";
    const existing = Object.values(this.state.players).find((p) => p.session === session);
    const initial: ConnState = { session, playerId: existing?.id ?? null };
    connection.setState(initial);

    if (existing) {
      // Reclaim on (re)connect: mark live, drop the disconnect timestamp.
      existing.connected = true;
      existing.disconnectedAt = undefined;
      await this.persistAndBroadcast();
    } else {
      // Not seated yet — send a public view so the client can render the join screen.
      this.pushView(connection);
    }
  }

  async onMessage(connection: Connection, message: string | ArrayBuffer | ArrayBufferView): Promise<void> {
    let raw: unknown;
    try {
      const text =
        typeof message === "string"
          ? message
          : new TextDecoder().decode(message instanceof ArrayBuffer ? message : (message as ArrayBufferView).buffer);
      raw = JSON.parse(text);
    } catch {
      return this.sendError(connection, ErrorCode.INVALID_INTENT);
    }

    const parsed = IntentSchema.safeParse(raw);
    if (!parsed.success) return this.sendError(connection, ErrorCode.INVALID_INTENT);
    const intent = parsed.data;
    const now = Date.now();
    const cs = connState(connection);

    if (intent.t === "join") {
      const session = cs?.session || intent.session;
      const res = handleJoin(this.state, session, intent.username, intent.create ?? false, now);
      if (res.error || !res.player) return this.sendError(connection, res.error);
      connection.setState({ session, playerId: res.player.id } satisfies ConnState);
      await this.persistAndBroadcast();
      return;
    }

    const playerId = cs?.playerId;
    if (!playerId) return this.sendError(connection, ErrorCode.NOT_SEATED);

    const res = applyIntent(this.state, playerId, intent, this.rng, now);
    if (!res.ok) return this.sendError(connection, res.error);
    await this.armAlarm(); // start_game may have scheduled the reveal
    await this.persistAndBroadcast();
  }

  async onClose(connection: Connection): Promise<void> {
    const cs = connState(connection);
    if (!cs?.playerId) return;

    // Only mark disconnected when NO other open connection shares this session (multi-tab safe).
    const stillOpen = [...this.getConnections()].some((c) => {
      const other = connState(c);
      return c.id !== connection.id && other?.session === cs.session;
    });
    if (stillOpen) return;

    const player = this.state.players[cs.playerId];
    if (!player) return;
    player.connected = false;
    player.disconnectedAt = Date.now();
    rescheduleGrace(this.state); // exactly one grace task, at the earliest deadline
    await this.armAlarm();
    await this.persistAndBroadcast();
  }

  async onAlarm(): Promise<void> {
    const now = Date.now();
    const due = this.state.alarms.filter((a) => a.dueAt <= now);
    this.state.alarms = this.state.alarms.filter((a) => a.dueAt > now);

    for (const task of due) {
      if (task.kind === "reveal") completeReveal(this.state, this.rng, now);
      else if (task.kind === "grace") sweepDisconnected(this.state, now);
    }
    rescheduleGrace(this.state); // re-arm grace for any seats still within their window

    // Tear down a truly empty room (covers both a grace sweep emptying it and a reveal that
    // completed on an already-empty ring). Never while ROLLING, so an in-flight reveal is safe.
    if (Object.keys(this.state.players).length === 0 && this.state.phase !== "ROLLING") {
      await this.ctx.storage.deleteAll();
      this.state = freshRoom(this.name); // reset in-memory authority so a warm DO can't resurrect it
      return;
    }
    await this.persistAndBroadcast();
    await this.armAlarm();
  }

  private async armAlarm(): Promise<void> {
    if (this.state.alarms.length === 0) return;
    const earliest = Math.min(...this.state.alarms.map((a) => a.dueAt));
    await this.ctx.storage.setAlarm(earliest);
  }

  private async persistAndBroadcast(): Promise<void> {
    await this.ctx.storage.put("state", this.state);
    for (const connection of this.getConnections()) this.pushView(connection);
  }

  private pushView(connection: Connection): void {
    const cs = connState(connection);
    connection.send(JSON.stringify({ type: "view", view: viewFor(this.state, cs?.playerId ?? null) }));
  }

  private sendError(connection: Connection, code: ErrorCodeType | undefined): void {
    const resolved = code ?? ErrorCode.INVALID_INTENT;
    connection.send(JSON.stringify({ type: "error", code: resolved, message: errorMessage(resolved) }));
  }
}
