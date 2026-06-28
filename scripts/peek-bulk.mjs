// Sanity-check the streaming ingest logic against the real bulk file (first N lines, no DB writes).
import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";

const file = process.env.SCRYFALL_BULK_FILE ?? "C:/Users/unive/Downloads/all-cards-20260628092123.json";
const EXCLUDED = new Set(["token", "double_faced_token", "emblem", "art_series"]);
const LIMIT = 30000;

const rl = createInterface({ input: createReadStream(file, { encoding: "utf8" }), crlfDelay: Infinity });
let scanned = 0,
  english = 0,
  tokens = 0;
const seen = new Set();
const dfc = [];
for await (const raw of rl) {
  let line = raw.trim();
  if (!line || line === "[" || line === "]") continue;
  if (line.endsWith(",")) line = line.slice(0, -1);
  let c;
  try {
    c = JSON.parse(line);
  } catch {
    continue;
  }
  scanned++;
  if (c.lang !== "en") continue;
  english++;
  if (EXCLUDED.has(c.layout)) {
    tokens++;
    continue;
  }
  const k = c.oracle_id ?? c.id;
  if (seen.has(k)) continue;
  seen.add(k);
  if (c.name.includes(" // ") && dfc.length < 3) dfc.push(`${c.name} [${c.layout}]`);
  if (scanned >= LIMIT) break;
}
console.log({ scanned, english, tokensSkipped: tokens, uniqueKept: seen.size });
console.log("DFC samples:", dfc);
