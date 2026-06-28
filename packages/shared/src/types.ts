// Canonical, server-side data model (architecture.md §6).
// The Durable Object holds the full RoomState; clients only ever see redacted `View`s (see views.ts).

export type PlayerId = string; // derived from the ephemeral session
export type ObjectId = string;
export type RoomCode = string; // 6 chars, unambiguous alphabet

export type Phase = "OPEN" | "ROLLING" | "IN_GAME" | "ENDED";
export type Role = "host" | "guest";

export type Zone =
  // public — true identity visible to all by default
  | "battlefield"
  | "graveyard"
  | "exile"
  | "stack"
  | "command"
  // hidden — default audience is the controller/owner only
  | "hand"
  | "library"
  // personal off-table
  | "stash";

/** Public zones: anyone may move objects out of these (honor system). */
export const PUBLIC_ZONES: readonly Zone[] = ["battlefield", "graveyard", "exile", "stack", "command"];
/** Hidden zones: identity defaults to owner/controller only. */
export const HIDDEN_ZONES: readonly Zone[] = ["hand", "library"];
/** Ordered zones: `position` is a numeric index, not coordinates. */
export const ORDERED_ZONES: readonly Zone[] = ["library", "stack"];

export function isPublicZone(zone: Zone): boolean {
  return PUBLIC_ZONES.includes(zone);
}
export function isOrderedZone(zone: Zone): boolean {
  return ORDERED_ZONES.includes(zone);
}

/** Which side/face is displayed. A number is a face index for DFC/flip via `card_faces`. */
export type Facing = "front" | "back" | number;

/** Index in an ordered zone, or {x,y} coordinates on the freeform battlefield. */
export type Position = number | { x: number; y: number };

/** Player-defined marker: counter AND/OR annotation. Counters and notes are one thing. */
export interface Label {
  name: string;
  value?: number;
  text?: string;
}

/** Identity of a created (token/marker) object. */
export interface TokenFace {
  name: string;
  pt?: string;
  text?: string;
  art?: string;
}

export interface GameObject {
  id: ObjectId;
  /** Fixed; return-to-owner at cleanup only. */
  owner: PlayerId;
  /** Mutable; permission keys on this. */
  controller: PlayerId;
  zone: Zone;
  position: Position;
  /** Free angle in degrees. The app assigns NO meaning (tap=90 is a player convention). */
  rotation: number;
  shownFace: Facing;
  /** The single, unified secrecy mechanism: who may know this object's TRUE identity. */
  identityAudience: PlayerId[];
  /** Host object id; group moves & rotates together. */
  attachedTo?: ObjectId;
  /** Player-defined counters + annotations. */
  labels: Label[];
  /** A real resolved card (mutually exclusive with `token`). */
  card?: { scryfallId: string };
  /** A created object (mutually exclusive with `card`). */
  token?: TokenFace;
}

export interface ResolvedDeck {
  cards: { scryfallId: string; qty: number }[];
  /** 1–2 scryfall ids (single commander or partners). */
  commanders: string[];
}

export interface Player {
  id: PlayerId;
  /** Reconnect token (sessionStorage on the client). Maps a session to exactly one seat. */
  session: string;
  username: string;
  seat: number; // 0..SEAT_CAP-1
  role: Role;
  connected: boolean;
  ready: boolean;
  deck?: ResolvedDeck;
  /** Life is simply labels[{name:"life"}] seeded to 40; also cmdr dmg / poison / etc. */
  labels: Label[];
  /** ms timestamp set on disconnect; used by the grace sweep. Cleared on reconnect. */
  disconnectedAt?: number;
}

/** The server-authoritative pre-game roll (US-6). */
export interface RollState {
  /** One die result per seated player; server-generated, ties already re-rolled. */
  results: Record<PlayerId, number>;
  /** Descending rank → clockwise seating ring; order[0] is the starting player. */
  order: PlayerId[];
  /** ms timestamp at which the reveal completes and the server seeds → IN_GAME. */
  revealAt: number;
}

/** Append-only audit trail (US-24 in iteration 2; useful from iteration 1 onward). */
export interface LogEvent {
  t: number;
  actor: PlayerId | "system";
  text: string;
}

export type AlarmKind = "reveal" | "grace";

/** A scheduled task. The DO has one alarm slot, so tasks are queued and the earliest is armed. */
export interface AlarmTask {
  kind: AlarmKind;
  dueAt: number;
}

export interface RoomState {
  code: RoomCode;
  phase: Phase;
  /**
   * The host's player id, or null if the room has not been created yet.
   * `hostId === null` is the canonical "uncreated room" signal: a join with create=false
   * to such a room is rejected as ROOM_NOT_FOUND (US-3).
   */
  hostId: PlayerId | null;
  players: Record<PlayerId, Player>;
  /** Clockwise order from the roll (US-6). Empty until ROLLING resolves. */
  seatingRing: PlayerId[];
  activePlayer?: PlayerId;
  objects: Record<ObjectId, GameObject>;
  /** Global counters/text (day/night, storm, monarch…). */
  tableLabels: Label[];
  roll?: RollState;
  log: LogEvent[];
  lastActivity: number;
  /** Pending scheduled tasks (roll reveal, grace sweep). */
  alarms: AlarmTask[];
}
