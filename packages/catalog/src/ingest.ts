// Ingest the Scryfall card catalog into Supabase `cards`. Two sources:
//   • SCRYFALL_BULK_FILE=<path>  → stream a LOCAL bulk JSON (e.g. an "All Cards" export). Required for
//     the big all-languages/all-printings file (~2.4 GB) — it is line-streamed, never JSON.parsed whole.
//   • (unset)                    → download Scryfall's "Oracle Cards" bulk over the network.
// Either way we keep one English, non-token printing per card. Run: pnpm --filter @mtg/catalog ingest
//
// Env (via dotenv, in packages/catalog/.env): SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.

import "dotenv/config";
import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { frontFaceNormalized, normalizeCardName } from "./normalize";

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_ANON_KEY;
const BULK_FILE = process.env.SCRYFALL_BULK_FILE;
const BATCH = 500;

// Non-deck objects pollute name resolution and create front-face collisions; skip them.
const EXCLUDED_LAYOUTS = new Set(["token", "double_faced_token", "emblem", "art_series"]);

interface ScryfallCard {
  id: string;
  oracle_id?: string;
  name: string;
  flavor_name?: string;
  lang?: string;
  layout?: string;
  set?: string;
  collector_number?: string;
  image_uris?: unknown;
  card_faces?: { name?: string; flavor_name?: string }[];
  type_line?: string;
  color_identity?: string[];
}

interface CardInsert {
  id: string;
  oracle_id: string | null;
  name: string;
  name_normalized: string;
  front_normalized: string;
  flavor_normalized: string[] | null;
  set: string | null;
  collector_number: string | null;
  image_uris: unknown;
  card_faces: unknown;
  layout: string | null;
  type_line: string | null;
  color_identity: string[];
}

/** Keep only English, non-token cards. */
function keep(c: ScryfallCard): boolean {
  if (c.lang && c.lang !== "en") return false;
  if (EXCLUDED_LAYOUTS.has(c.layout ?? "")) return false;
  return true;
}

/**
 * Normalized flavor name(s) on a printing. Some reprints carry a printed alternate name in
 * `flavor_name` (top-level, e.g. "Barrow-Downs" on Bojuka Bog; or per-face on Godzilla-style DFCs).
 * Decklist exporters sometimes paste that printed name, so it must resolve to the real card. We
 * collect both the full and front-face normalization so a "Flavor // Back" form also matches.
 */
function flavorNamesOf(c: ScryfallCard): string[] {
  const out: string[] = [];
  const add = (s?: string | null): void => {
    if (!s) return;
    out.push(normalizeCardName(s), frontFaceNormalized(s));
  };
  add(c.flavor_name);
  for (const face of c.card_faces ?? []) add(face.flavor_name);
  return out;
}

function projectRow(c: ScryfallCard): CardInsert {
  return {
    id: c.id,
    oracle_id: c.oracle_id ?? null,
    name: c.name,
    name_normalized: normalizeCardName(c.name),
    front_normalized: frontFaceNormalized(c.name),
    flavor_normalized: null, // filled from the union of flavor names across ALL printings
    set: c.set ?? null,
    collector_number: c.collector_number ?? null,
    image_uris: c.image_uris ?? null,
    card_faces: c.card_faces ?? null,
    layout: c.layout ?? null,
    type_line: c.type_line ?? null,
    color_identity: c.color_identity ?? [],
  };
}

async function upsert(supabase: SupabaseClient, rows: CardInsert[]): Promise<void> {
  const { error } = await supabase.from("cards").upsert(rows, { onConflict: "id" });
  if (error) throw new Error(`upsert failed: ${error.message}`);
}

/**
 * Stream a local bulk file line-by-line (one card object per line, wrapped in a JSON array).
 *
 * Flavor names force a two-thing accumulation: we keep ONE canonical row per card (the first English
 * printing) but the printed flavor name we want to resolve (e.g. "Barrow-Downs") usually lives on a
 * DIFFERENT printing. So we union every printing's flavor names by oracle id and attach them to the
 * canonical row at the end. Holding ~35k projected rows in memory is a few tens of MB — fine.
 */
async function ingestFromFile(supabase: SupabaseClient, file: string): Promise<void> {
  console.log(`Streaming local bulk file: ${file}`);
  const canonical = new Map<string, CardInsert>(); // dedupeKey -> first English printing
  const flavors = new Map<string, Set<string>>(); // dedupeKey -> union of normalized flavor names
  let scanned = 0;

  const rl = createInterface({ input: createReadStream(file, { encoding: "utf8" }), crlfDelay: Infinity });
  for await (const rawLine of rl) {
    let line = rawLine.trim();
    if (line === "" || line === "[" || line === "]") continue;
    if (line.endsWith(",")) line = line.slice(0, -1);

    let card: ScryfallCard;
    try {
      card = JSON.parse(line) as ScryfallCard;
    } catch {
      continue; // skip any malformed line defensively
    }
    scanned++;
    if (!keep(card)) continue;

    const dedupeKey = card.oracle_id ?? card.id;
    for (const fn of flavorNamesOf(card)) {
      let set = flavors.get(dedupeKey);
      if (!set) flavors.set(dedupeKey, (set = new Set()));
      set.add(fn);
    }
    if (!canonical.has(dedupeKey)) canonical.set(dedupeKey, projectRow(card)); // FIRST printing wins
  }

  // Attach the flavor-name union to each canonical row (excluding any that merely echo the real name).
  const rows: CardInsert[] = [];
  let withFlavor = 0;
  for (const [key, row] of canonical) {
    const set = flavors.get(key);
    if (set) {
      set.delete(row.name_normalized);
      set.delete(row.front_normalized);
    }
    if (set && set.size) {
      row.flavor_normalized = [...set];
      withFlavor++;
    }
    rows.push(row);
  }

  let upserted = 0;
  for (let i = 0; i < rows.length; i += BATCH) {
    await upsert(supabase, rows.slice(i, i + BATCH));
    upserted += Math.min(BATCH, rows.length - i);
    if (upserted % 5000 < BATCH) console.log(`  upserted ${upserted}/${rows.length}…`);
  }
  console.log(
    `Done. Scanned ${scanned} objects, ingested ${rows.length} unique English cards ` +
      `(${withFlavor} with a printed flavor name).`,
  );
}

interface ScryfallBulkEntry {
  type: string;
  download_uri: string;
}

/** Fallback: download Scryfall's Oracle Cards bulk over the network. */
async function ingestFromNetwork(supabase: SupabaseClient): Promise<void> {
  const headers = { "User-Agent": "mtg-vtt-catalog-ingest/0.1", Accept: "application/json" };
  console.log("Fetching Scryfall bulk-data index…");
  const index = (await (await fetch("https://api.scryfall.com/bulk-data", { headers })).json()) as {
    data: ScryfallBulkEntry[];
  };
  const oracle = index.data.find((d) => d.type === "oracle_cards");
  if (!oracle) throw new Error('Could not find the "oracle_cards" bulk entry.');

  console.log(`Downloading ${oracle.download_uri} …`);
  const cards = (await (await fetch(oracle.download_uri, { headers })).json()) as ScryfallCard[];
  const rows = cards.filter(keep).map((c) => {
    const row = projectRow(c);
    // Oracle Cards is one printing per card, so this only catches flavor names on THAT printing — the
    // local All-Cards file (which sees every reprint) is what reliably resolves flavor names.
    const fl = flavorNamesOf(c).filter((f) => f !== row.name_normalized && f !== row.front_normalized);
    if (fl.length) row.flavor_normalized = [...new Set(fl)];
    return row;
  });
  console.log(`Projecting ${rows.length} cards (skipped ${cards.length - rows.length})…`);

  for (let i = 0; i < rows.length; i += BATCH) {
    await upsert(supabase, rows.slice(i, i + BATCH));
    if (i % 5000 === 0) console.log(`  upserted ${i}/${rows.length}…`);
  }
  console.log(`Done. Ingested ${rows.length} cards.`);
}

async function main(): Promise<void> {
  if (!SUPABASE_URL || !SUPABASE_KEY) {
    throw new Error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (or SUPABASE_ANON_KEY) in the environment.");
  }
  const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);
  if (BULK_FILE) await ingestFromFile(supabase, BULK_FILE);
  else await ingestFromNetwork(supabase);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
