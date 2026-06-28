// Resolve a parsed decklist against the local card DB (US-4 "Resolution & feedback").
// Duplicate body lines sum; unresolved lines are FLAGGED, never dropped; commanders are forced to
// qty 1 and NOT added to the library (literal — no cross-boundary dedupe); NO legality validation.

import type { ResolvedDeck } from "@mtg/shared";
import { normalizeCardName } from "./normalize";
import { parseDecklist } from "./parse";
import type { BatchLookup, ResolveResult } from "./types";

export async function resolveDecklist(text: string, lookup: BatchLookup): Promise<ResolveResult> {
  const parsed = parseDecklist(text);

  // Collect the distinct normalized names across body + commanders for ONE batch lookup.
  const names = new Set<string>();
  for (const b of parsed.body) names.add(normalizeCardName(b.name));
  for (const c of parsed.commanders) names.add(normalizeCardName(c));
  const map = names.size ? await lookup([...names]) : new Map();

  // Body: sum duplicate quantities by resolved scryfall id; flag the rest.
  const byId = new Map<string, number>();
  const unresolved: string[] = [];
  let totalCards = 0;
  let resolvedCount = 0;
  for (const b of parsed.body) {
    totalCards += b.qty;
    const ref = map.get(normalizeCardName(b.name));
    if (ref) {
      byId.set(ref.scryfallId, (byId.get(ref.scryfallId) ?? 0) + b.qty);
      resolvedCount += b.qty;
    } else {
      unresolved.push(b.raw);
    }
  }

  // Commanders: independent of the body (a name in both places ends up in BOTH zones).
  const commanderIds: string[] = [];
  const commanderUnresolved: string[] = [];
  for (const c of parsed.commanders) {
    const ref = map.get(normalizeCardName(c));
    if (ref) commanderIds.push(ref.scryfallId);
    else commanderUnresolved.push(c);
  }

  const blockers: string[] = [];
  if (parsed.error) blockers.push(parsed.error);
  if (commanderUnresolved.length > 0) {
    blockers.push(`Commander not found: ${commanderUnresolved.join(", ")}`);
  }
  if (resolvedCount === 0 && !parsed.error) {
    blockers.push("No deck cards resolved — check the names.");
  }

  const hasCommander = parsed.commanders.length > 0 && !parsed.error;
  const ok = hasCommander && commanderUnresolved.length === 0 && resolvedCount > 0;

  const deck: ResolvedDeck | undefined = ok
    ? {
        cards: [...byId.entries()].map(([scryfallId, qty]) => ({ scryfallId, qty })),
        commanders: commanderIds,
      }
    : undefined;

  return { ok, deck, totalCards, resolvedCount, unresolved, commanderUnresolved, blockers };
}
