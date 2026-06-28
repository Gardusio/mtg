// Supabase-backed BatchLookup. Used SERVER-SIDE only (the web /api/resolve-deck route) to turn
// normalized names into scryfall ids. The Durable Object never touches Supabase (architecture §1).

import type { SupabaseClient } from "@supabase/supabase-js";
import type { BatchLookup, CardRef } from "./types";

interface CardRow {
  id: string;
  name: string;
  name_normalized: string;
  front_normalized: string | null;
  flavor_normalized: string[] | null;
}

const COLUMNS = "id,name,name_normalized,front_normalized,flavor_normalized";

/**
 * Resolve normalized names against the `cards` table. A name matches, in priority order:
 *   1. the full normalized name (`name_normalized`),
 *   2. the front-face name (`front_normalized`) — a double-faced card listed by its front face only
 *      (e.g. "Sephiroth, Fabled SOLDIER" for "Sephiroth… // …One-Winged Angel"),
 *   3. any printed flavor name (`flavor_normalized`) — a reprint's alternate printed name pasted from
 *      a decklist exporter (e.g. "Barrow-Downs" -> Bojuka Bog).
 * Earlier matches win, so a real card name is never shadowed by another card's flavor name.
 */
export function createSupabaseLookup(client: SupabaseClient, table = "cards"): BatchLookup {
  return async (normalizedNames) => {
    const map = new Map<string, CardRef>();
    if (normalizedNames.length === 0) return map;

    const CHUNK = 400; // keep each IN() list a sane size
    for (let i = 0; i < normalizedNames.length; i += CHUNK) {
      const slice = normalizedNames.slice(i, i + CHUNK);
      const wanted = new Set(slice);

      // 1. Exact full-name matches.
      const exact = await client.from(table).select(COLUMNS).in("name_normalized", slice);
      if (exact.error) throw new Error(`catalog lookup failed: ${exact.error.message}`);
      for (const row of (exact.data ?? []) as CardRow[]) {
        if (!map.has(row.name_normalized)) map.set(row.name_normalized, { scryfallId: row.id, name: row.name });
      }

      // 2. Front-face matches (DFC/MDFC/split/adventure referenced by their front face only).
      const front = await client.from(table).select(COLUMNS).in("front_normalized", slice);
      if (front.error) throw new Error(`cata