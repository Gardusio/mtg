// Tunable constants shared by the Durable Object (authority) and the web client.
// These encode the fixed v1 rules from us_foundation.md (life 40, 4 seats, opening 7, etc.).

/** Max seats per lobby (US-2). */
export const SEAT_CAP = 4;

/** Fixed starting life for v1 (US-2). Stored as a player label {name:"life"}. */
export const STARTING_LIFE = 40;

/** Opening hand size drawn at seed (US-6). */
export const OPENING_HAND_SIZE = 7;

/** Room code length (US-2). */
export const ROOM_CODE_LENGTH = 6;

/**
 * Unambiguous room-code alphabet: no 0/O, 1/I/L to avoid copy/transcription errors.
 * 31 symbols → 31^6 ≈ 887M codes, ample for collision-checked 4-friend usage.
 */
export const ROOM_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

/** Username constraints (US-1): trimmed, 1–20 printable characters. */
export const USERNAME_MIN_LENGTH = 1;
export const USERNAME_MAX_LENGTH = 20;

/** Max commander lines accepted by the positional convention (US-4): single or partners. */
export const COMMANDER_MAX = 2;

/**
 * Reconnect grace (shared definitions / US-3): a disconnected seat is retained ~5 min
 * before being freed. Reconnecting within the window reclaims it intact.
 */
export const RECONNECT_GRACE_MS = 5 * 60 * 1000;

/**
 * Lobby idle TTL: a room with no connected seats is destroyed after this much idle time
 * (in addition to immediate destruction once all seats are swept). Backstop for stale rooms.
 */
export const LOBBY_IDLE_TTL_MS = 6 * 60 * 60 * 1000;

/** Sides on the pre-game die (US-6). A d20 keeps ties rare while staying recognizable. */
export const ROLL_DIE_SIDES = 20;

/**
 * Duration of the synced, non-interactive roll reveal animation before the server seeds
 * and transitions ROLLING → IN_GAME (US-6). Server-driven so all clients stay in sync.
 */
export const ROLL_REVEAL_MS = 4000;

/**
 * PartyServer party name; clients connect to /parties/<PARTY_NAME>/<roomCode>.
 * PartyServer routes by the kebab-case of the Durable Object binding/class name, so this MUST be
 * the kebab-case of the DO class — "GameRoom" → "game-room". (There is no default "main" party.)
 */
export const PARTY_NAME = "game-room";
