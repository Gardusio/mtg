// Egocentric table layout (US-6): each player sees themselves at the bottom, so placement is fully
// captured by the cyclic seating ring rotated to put `you` first. No absolute seat coordinates.

import type { PlayerId } from "@mtg/shared";

/** Rotate the clockwise ring so `you` is first (bottom). Returns a copy; ring order is preserved. */
export function egocentricRing(ring: PlayerId[], you: PlayerId | null): PlayerId[] {
  if (!you) return ring.slice();
  const idx = ring.indexOf(you);
  if (idx < 0) return ring.slice();
  return [...ring.slice(idx), ...ring.slice(0, idx)];
}

export type SeatSlot = "bottom" | "left" | "top" | "right";

/**
 * Screen slots for an egocentric ring, by player count. Index 0 (you) is always bottom; the rest
 * follow clockwise (next player to your left). Cosmetic only.
 */
export function slotsForCount(count: number): SeatSlot[] {
  switch (count) {
    case 0:
      return [];
    case 1:
      return ["bottom"];
    case 2:
      return ["bottom", "top"];
    case 3:
      return ["bottom", "left", "right"];
    default:
      return ["bottom", "left", "top", "right"];
  }
}

/** Pair each player in the egocentric ring with a screen slot. */
export function seatLayout(ring: PlayerId[], you: PlayerId | null): { id: PlayerId; slot: SeatSlot }[] {
  const ego = egocentricRing(ring, you);
  const slots = slotsForCount(ego.length);
  return ego.map((id, i) => ({ id, slot: slots[i] ?? "top" }));
}
