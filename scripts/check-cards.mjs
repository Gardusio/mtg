// Inspect the Supabase `cards` table: row count, a few sample rows, and whether specific names
// resolve. Run from repo root: node scripts/check-cards.mjs

import { readFileSync } from "node:fs";

const raw = readFileSync("apps/web/.env.local", "utf8");
const env = {};
for (const line of raw.split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "").trim();
}
const base = env.SUPABASE_URL.replace(/\/+$/, "");
const headers = { apikey: env.SUPABASE_ANON_KEY, Authorization: `Bearer ${env.SUPABASE_ANON_KEY}` };

// 1. Row count
const countRes = await fetch(`${base}/rest/v1/cards?select=id&limit=1`, {
  headers: { ...headers, Prefer: "count=exact" },
});
console.log("HTTP", countRes.status, "row count (content-range):", countRes.headers.get("content-range"));

// 2. Sample rows
const sample = await (await fetch(`${base}/rest/v1/cards?select=name,name_normalized&limit=5`, { headers })).json();
console.log("\nsample rows:", JSON.stringify(sample, null, 2));

// 3. Specific lookups (exactly what the app does)
for (const name of ["sol ring", "forest", "augur of autumn", "command tower"]) {
  const q = `${base}/rest/v1/cards?name_normalized=eq.${encodeURIComponent(name)}&select=name,name_normalized`;
  const rows = await (await fetch(q, { headers })).json();
  console.log(`lookup "${name}" →`, JSON.stringify(rows));
}
