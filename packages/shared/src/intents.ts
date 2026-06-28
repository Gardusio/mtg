// Wire protocol: client → server intents (architecture.md §7).
// zod validates message *shape* and is the single source of truth for the wire types.
// Permission and secrecy are enforced in the engine; rules are NEVER enforced.
//
// Iteration 1 (us_foundation.md, US-1..US-6) uses only the lobby/setup intents below.
// The full object/zone/table primitive intents (US-7..US-35) are deferred to iteration 2
// and intentionally not part of this union yet — the engine's exhaustive switch stays small.

import { z } from "zod";
import { COMMANDER_MAX } from "./constants";
import type { ResolvedDeck } from "./types";

export const ResolvedDeckSchema: z.ZodType<ResolvedDeck> = z.object({
  cards: z.array(
    z.object({
      scryfallId: z.string().min(1),
      qty: z.number().int().positive(),
    }),
  ),
  commanders: z.array(z.string().min(1)).min(1).max(COMMANDER_MAX),
});

/**
 * Join (or create, or reclaim) a seat.
 * - `create: true`  → "Create lobby": become host iff the room is uncreated (hostId === null).
 * - `create` falsy  → "Join lobby": rejected with ROOM_NOT_FOUND if the room is uncreated.
 * - If `session` already owns a seat in this room, returning reclaims it intact in any phase
 *   (username is ignored on reclaim; the original seat/role/deck/ready are preserved).
 */
export const JoinIntentSchema = z.object({
  t: z.literal("join"),
  session: z.string().min(1),
  username: z.string(),
  create: z.boolean().optional(),
});

/** Set/replace this seat's deck (US-4). The decklist is resolved client-side at import. */
export const SetDeckIntentSchema = z.object({
  t: z.literal("set_deck"),
  deck: ResolvedDeckSchema,
});

/** Toggle this seat's ready flag (US-5). */
export const SetReadyIntentSchema = z.object({
  t: z.literal("set_ready"),
  ready: z.boolean(),
});

/** Host-only: begin the game (US-5 → US-6). Snapshot-checked, no race. */
export const StartGameIntentSchema = z.object({
  t: z.literal("start_game"),
});

export const IntentSchema = z.discriminatedUnion("t", [
  JoinIntentSchema,
  SetDeckIntentSchema,
  SetReadyIntentSchema,
  StartGameIntentSchema,
]);

export type Intent = z.infer<typeof IntentSchema>;
export type JoinIntent = z.infer<typeof JoinIntentSchema>;
export type SetDeckIntent = z.infer<typeof SetDeckIntentSchema>;
export type SetReadyIntent = z.infer<typeof SetReadyIntentSchema>;
export type StartGameIntent = z.infer<typeof StartGameIntentSchema>;

/**
 * Stable rejection codes. US-3 requires distinct messages for the lobby rejections;
 * the client maps these codes to user-facing copy.
 */
export const ErrorCode = {
  INVALID_INTENT: "INVALID_INTENT",
  ROOM_NOT_FOUND: "ROOM_NOT_FOUND",
  ROOM_CODE_TAKEN: "ROOM_CODE_TAKEN",
  ROOM_FULL: "ROOM_FULL",
  GAME_STARTED: "GAME_STARTED",
  USERNAME_TAKEN: "USERNAME_TAKEN",
  USERNAME_INVALID: "USERNAME_INVALID",
  NOT_SEATED: "NOT_SEATED",
  NOT_HOST: "NOT_HOST",
  NOT_OPEN: "NOT_OPEN",
  NOT_ALL_READY: "NOT_ALL_READY",
  NO_PLAYERS_READY: "NO_PLAYERS_READY",
  NO_DECK: "NO_DECK",
  PERMISSION_DENIED: "PERMISSION_DENIED",
} as const;

export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];
