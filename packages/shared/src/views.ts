// Wire protocol: server → client messages (architecture.md §5, §7).
// A `View` is the ONLY thing a client ever sees. The server holds full truth and emits a
// per-connection redacted View via `viewFor(state, viewer)` — never a single shared payload.
// Hidden identities (opponents' hands, all libraries) are NEVER transmitted; they appear only
// as counts. This file defines the redacted shapes; the redaction itself lives in apps/party.

import type {
  Facing,
  Label,
  LogEvent,
  Phase,
  PlayerId,
  Position,
  RoomCode,
  Role,
  TokenFace,
  Zone,
} from "./types";

/** Public, non-secret facts about a seat — safe to show everyone. */
export interface PlayerPublic {
  id: PlayerId;
  username: string;
  seat: number;
  role: Role;
  connected: boolean;
  ready: boolean;
  /** Whether a resolved deck with a commander is loaded (US-2 "deck status"). Contents stay private. */
  hasDeck: boolean;
  /** Public labels only (life once seeded, commander damage, poison…). */
  publicLabels: Label[];
}

/** The true identity of an object — OMITTED from the view unless the viewer is in its audience. */
export interface ObjectIdentity {
  scryfallId?: string;
  token?: TokenFace;
}

/** A battlefield/zone object as seen by one viewer. `identity` present iff viewer ∈ audience. */
export interface ObjectView {
  id: string;
  zone: Zone;
  owner: PlayerId;
  controller: PlayerId;
  position: Position;
  rotation: number;
  shownFace: Facing;
  labels: Label[];
  attachedTo?: string;
  /** Present only when `identity` is — token-vs-card is part of the true identity. */
  isToken?: boolean;
  identity?: ObjectIdentity;
}

/** A hidden pile the viewer may not see into — only its size (opponents' hands, all libraries). */
export interface HiddenCount {
  owner: PlayerId;
  zone: Zone;
  count: number;
}

/** The roll, as broadcast for the synced reveal animation (US-6). */
export interface RollView {
  /** One die result per player; identical for every client (server-authoritative). */
  results: { player: PlayerId; die: number }[];
  /** Final descending ranking → clockwise ring; order[0] starts. */
  order: PlayerId[];
  /** ms timestamp at which the reveal completes and the seeded table appears. */
  revealAt: number;
}

/** The complete redacted snapshot for one viewer. */
export interface View {
  phase: Phase;
  code: RoomCode;
  /** The viewer's own player id, or null if this connection has not been seated yet. */
  you: PlayerId | null;
  hostId: PlayerId | null;
  seatCap: number;
  players: PlayerPublic[];
  /** Clockwise order from the roll; empty until ROLLING resolves. Render egocentrically (you at bottom). */
  seatingRing: PlayerId[];
  activePlayer?: PlayerId;
  /** Objects the viewer may see at all; `identity` is gated per object. */
  objects: ObjectView[];
  /** Opponents' hands and all libraries, as counts only. */
  hiddenCounts: HiddenCount[];
  tableLabels: Label[];
  /** Recent log events. */
  log: LogEvent[];
  /** Present during ROLLING (and briefly readable after, for late joiners). */
  roll?: RollView;
}

/** Server → client message envelope. */
export type ServerMsg =
  | { type: "view"; view: View }
  | { type: "error"; code: string; message: string };
