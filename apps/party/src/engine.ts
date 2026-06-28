// The pure engine: lobby/identity (US-1..3), deck + ready (US-4/5), host start + roll + seed (US-6).
// Enforces PERMISSION and SECRECY only — never a game rule. All functions are pure of I/O: they take
// an explicit `now` and `Rng` so the Durable Object can stay a thin shell and tests stay deterministic.

import {
  ErrorCode,
  RECONNECT_GRACE_MS,
  ROLL_DIE_SIDES,
  ROLL_REVEAL_MS,
  SEAT_CAP,
  isValidUsername,
  normalizeUsername,
  type Intent,
  type Player,
  type PlayerId,
  type RoomCode,
  type RoomState,
  type Role,
} from "@mtg/shared";
import type { Rng } from "./rng";
import { seedPlayer } from "./seed";

export type ErrorCodeValue = (typeof ErrorCode)[keyof typeof ErrorCode];

export function freshRoom(code: RoomCode): RoomState {
  return {
    code,
    phase: "OPEN",
    hostId: null,
    players: {},
    seatingRing: [],
    activePlayer: undefined,
    objects: {},
    tableLabels: [],
    roll: undefined,
    log: [],
    lastActivity: 0,
    alarms: [],
  };
}

function logEvent(state: RoomState, actor: PlayerId | "system", text: string, now: number): void {
  state.log.push({ t: now, actor, text });
  if (state.log.length > 500) state.log.splice(0, state.log.length - 500);
}

function lowestFreeSeat(state: RoomState): number {
  const taken = new Set(Object.values(state.players).map((p) => p.seat));
  for (let i = 0; i < SEAT_CAP; i++) if (!taken.has(i)) return i;
  return -1;
}

function findBySession(state: RoomState, session: string): Player | undefined {
  return Object.values(state.players).find((p) => p.session === session);
}

function mkPlayer(session: string, username: string, seat: number, role: Role): Player {
  return {
    id: crypto.randomUUID(),
    session,
    username,
    seat,
    role,
    connected: true,
    ready: false,
    deck: undefined,
    labels: [],
    disconnectedAt: undefined,
  };
}

export interface JoinResult {
  player?: Player;
  error?: ErrorCodeValue;
}

/**
 * Join / create / reclaim a seat (US-1, US-2, US-3). Pure; the DO arms alarms + broadcasts after.
 * Reclaim wins over everything: a returning session reclaims its seat intact in ANY phase.
 */
export function handleJoin(
  state: RoomState,
  session: string,
  usernameRaw: string,
  create: boolean,
  now: number,
): JoinResult {
  // Reclaim: this session already owns a seat → take it back (deck/ready/role/seat preserved).
  const existing = findBySession(state, session);
  if (existing) {
    existing.connected = true;
    existing.disconnectedAt = undefined;
    state.lastActivity = now;
    return { player: existing };
  }

  const username = normalizeUsername(usernameRaw);
  if (!isValidUsername(username)) return { error: ErrorCode.USERNAME_INVALID };

  // Uncreated room: hostId === null is the canonical "does not exist yet" signal.
  if (state.hostId === null) {
    if (!create) return { error: ErrorCode.ROOM_NOT_FOUND };
    const player = mkPlayer(session, username, 0, "host");
    state.players[player.id] = player;
    state.hostId = player.id;
    state.lastActivity = now;
    logEvent(state, "system", `${username} created the lobby`, now);
    return { player };
  }

  // Created room.
  if (create) return { error: ErrorCode.ROOM_CODE_TAKEN }; // code collision — client retries a new code
  if (state.phase !== "OPEN") return { error: ErrorCode.GAME_STARTED }; // no new joins past OPEN

  if (Object.values(state.players).some((p) => p.username.toLowerCase() === username.toLowerCase())) {
    return { error: ErrorCode.USERNAME_TAKEN };
  }

  const seat = lowestFreeSeat(state);
  if (seat < 0) return { error: ErrorCode.ROOM_FULL };

  const player = mkPlayer(session, username, seat, "guest");
  state.players[player.id] = player;
  state.lastActivity = now;
  logEvent(state, "system", `${username} joined`, now);
  return { player };
}

export interface ApplyResult {
  ok: boolean;
  error?: ErrorCodeValue;
}

/** Apply a seated player's intent (set_deck / set_ready / start_game). Permission-checked. */
export function applyIntent(
  state: RoomState,
  playerId: PlayerId,
  intent: Intent,
  rng: Rng,
  now: number,
): ApplyResult {
  const actor = state.players[playerId];
  if (!actor) return { ok: false, error: ErrorCode.NOT_SEATED };

  switch (intent.t) {
    case "join":
      // join is handled by handleJoin, not here.
      return { ok: false, error: ErrorCode.INVALID_INTENT };

    case "set_deck": {
      if (state.phase !== "OPEN") return { ok: false, error: ErrorCode.NOT_OPEN };
      actor.deck = intent.deck;
      actor.ready = false; // replacing the deck clears the ready flag (US-4/US-5)
      const total = intent.deck.cards.reduce((n, c) => n + c.qty, 0);
      state.lastActivity = now;
      logEvent(state, playerId, `${actor.username} loaded a deck (${total} cards)`, now);
      return { ok: true };
    }

    case "set_ready": {
      if (state.phase !== "OPEN") return { ok: false, error: ErrorCode.NOT_OPEN };
      if (intent.ready && (!actor.deck || actor.deck.commanders.length === 0)) {
        return { ok: false, error: ErrorCode.NO_DECK };
      }
      actor.ready = intent.ready;
      state.lastActivity = now;
      logEvent(state, playerId, `${actor.username} is ${intent.ready ? "ready" : "not ready"}`, now);
      return { ok: true };
    }

    case "start_game": {
      if (state.hostId !== playerId) return { ok: false, error: ErrorCode.NOT_HOST };
      if (state.phase !== "OPEN") return { ok: false, error: ErrorCode.NOT_OPEN };
      // Snapshot check (US-5): all connected players ready, and at least one ready (solo allowed).
      const connected = Object.values(state.players).filter((p) => p.connected);
      const ready = connected.filter((p) => p.ready);
      if (ready.length === 0) return { ok: false, error: ErrorCode.NO_PLAYERS_READY };
      if (ready.length !== connected.length) return { ok: false, error: ErrorCode.NOT_ALL_READY };
      startGame(state, rng, now);
      return { ok: true };
    }

    default:
      return { ok: false, error: ErrorCode.INVALID_INTENT };
  }
}

/** Server-authoritative roll over the players in the game (those ready with a deck). */
function rollForOrder(players: PlayerId[], rng: Rng): Record<PlayerId, number> {
  const results: Record<PlayerId, number> = {};
  for (const id of players) results[id] = rng.rollDie(ROLL_DIE_SIDES);

  // Re-roll ties among only the tied players, repeating until every value is distinct (US-6).
  // Bounded to avoid a pathological infinite loop (impossible with d20 and ≤4 players).
  for (let guard = 0; guard < 1000; guard++) {
    const byValue = new Map<number, PlayerId[]>();
    for (const id of players) {
      const v = results[id];
      const arr = byValue.get(v);
      if (arr) arr.push(id);
      else byValue.set(v, [id]);
    }
    let hadTie = false;
    for (const ids of byValue.values()) {
      if (ids.length > 1) {
        hadTie = true;
        for (const id of ids) results[id] = rng.rollDie(ROLL_DIE_SIDES);
      }
    }
    if (!hadTie) break;
  }
  return results;
}

/** OPEN → ROLLING: compute the roll + ring now; the reveal/seed happens on the alarm (US-6). */
export function startGame(state: RoomState, rng: Rng, now: number): void {
  // The game roster is every ready player with a deck. The start gate (applyIntent) already
  // guaranteed all CONNECTED players are ready; a ready player who dropped within reconnect grace
  // still holds their seat, so they are intentionally seeded too ("each seat is seeded", US-6).
  const players = Object.values(state.players)
    .filter((p) => p.ready && p.deck)
    .map((p) => p.id);

  const results = rollForOrder(players, rng);
  const order = [...players].sort((a, b) => results[b] - results[a]); // highest die starts
  state.phase = "ROLLING";
  state.roll = { results, order, revealAt: now + ROLL_REVEAL_MS };
  state.seatingRing = order;
  state.activePlayer = order[0];
  state.alarms.push({ kind: "reveal", dueAt: now + ROLL_REVEAL_MS });
  logEvent(state, "system", "Rolling for turn order…", now);
}

/** ROLLING → IN_GAME: seed every seat, arrange the table, clear the roll (US-6). */
export function completeReveal(state: RoomState, rng: Rng, now: number): void {
  if (state.phase !== "ROLLING") return;
  for (const id of state.seatingRing) {
    const p = state.players[id];
    if (p) seedPlayer(state, p, rng);
  }
  state.phase = "IN_GAME";
  state.roll = undefined; // table is placed; the reveal is over
  state.lastActivity = now;
  logEvent(state, "system", "Game started — table seeded", now);
}

/**
 * Keep exactly ONE pending grace task, armed for the earliest deadline among currently disconnected
 * players. Called after a disconnect and after a grace sweep so reconnect/disconnect churn cannot
 * pile up stale tasks, while still guaranteeing every disconnected seat is eventually swept.
 */
export function rescheduleGrace(state: RoomState): void {
  state.alarms = state.alarms.filter((a) => a.kind !== "grace");
  const deadlines = Object.values(state.players)
    .filter((p) => !p.connected && p.disconnectedAt !== undefined)
    .map((p) => (p.disconnectedAt as number) + RECONNECT_GRACE_MS);
  if (deadlines.length > 0) state.alarms.push({ kind: "grace", dueAt: Math.min(...deadlines) });
}

export interface SweepResult {
  roomEmpty: boolean;
}

/** Free seats whose reconnect grace has expired (US-3 / shared definitions). */
export function sweepDisconnected(state: RoomState, now: number): SweepResult {
  for (const p of Object.values(state.players)) {
    if (!p.connected && p.disconnectedAt !== undefined && p.disconnectedAt + RECONNECT_GRACE_MS <= now) {
      delete state.players[p.id];
      logEvent(state, "system", `${p.username} left`, now);

      // Remove their objects and any references so views never dangle.
      for (const [oid, o] of Object.entries(state.objects)) {
        if (o.owner === p.id) delete state.objects[oid];
      }
      state.seatingRing = state.seatingRing.filter((id) => id !== p.id);
      if (state.activePlayer === p.id) state.activePlayer = state.seatingRing[0];

      // Reassign host if the host's seat was freed.
      if (state.hostId === p.id) {
        const remaining = Object.values(state.players).sort((a, b) => a.seat - b.seat);
        const next = remaining[0];
        state.hostId = next ? next.id : null;
        if (next) next.role = "host";
      }
    }
  }
  return { roomEmpty: Object.keys(state.players).length === 0 };
}
