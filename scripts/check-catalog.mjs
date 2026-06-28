// Diagnose "catalog lookup failed: fetch failed". Reproduces the exact request the web app's
// /api/resolve-deck route makes to Supabase and prints the REAL underlying cause (which the generic
// "fetch failed" message hides). Run from the repo root: node scripts/check-catalog.mjs

import { readFileSync } from "node:fs";

const ENV_PATH = "apps/web/.env.local";
let raw;
try {
  raw = readFileSync(ENV_PATH, "utf8");
} catch {
  console.error(`Could not read ${ENV_PATH}. Create it from apps/web/.env.example first.`);
  process.exit(1);
}

const env = {};
for (const line of raw.split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "").trim();
}

const url = env.SUPABASE_URL;
const key = env.SUPABASE_ANON_KEY;
console.log("SUPABASE_URL     =", JSON.stringify(url));
console.log("anon key length  =", key ? key.length : "(missing)");
console.log("HTTPS_PROXY      =", process.env.HTTPS_PROXY ?? process.env.https_proxy ?? "(none)");

if (!url || !key) {
  console.error("\n✗ SUPABASE_URL or SUPABASE_ANON_KEY is missing/empty in apps/web/.env.local");
  process.exit(1);
}
if (url.toLowerCase().includes("your-project")) {
  console.error("\n✗ SUPABASE_URL is still the placeholder. Put your real project URL there.");
  process.exit(1);
}
if (key.length < 40) {
  console.error(`\n✗ SUPABASE_ANON_KEY looks like a placeholder (length ${key.length}). The real anon key is a long JWT (~200+ chars).`);
  process.exit(1);
}

const target = url.replace(/\/+$/, "") + "/rest/v1/cards?select=name_normalized&limit=1";
console.log("\nProbing:", target, "\n");

try {
  const t0 = Date.now();
  const res = await fetch(target, { headers: { apikey: key, Authorization: `Bearer ${key}` } });
  const body = await res.text();
  console.log(`✓ Reached Supabase in ${Date.now() - t0}ms — HTTP ${res.status} ${res.statusText}`);
  console.log("Body:", body.slice(0, 400));
  if (res.status === 200) console.log("\nCatalog is reachable. If a row came back, the app should work.");
  else if (res.status === 401 || res.status === 403) {
    console.log("\n→ Auth/RLS issue: check the anon key, or enable a public read policy (see sql/schema.sql).");
  } else if (body.includes("does not exist")) {
    console.log("\n→ The `cards` table doesn't exist yet. Run packages/catalog/sql/schema.sql.");
  }
} catch (e) {
  console.error("✗ fetch failed. Underlying cause:");
  console.error(e.cause ?? e);
  console.error(
    "\nDNS error (ENOTFOUND) → wrong SUPABASE_URL." +
      "\nTimeout/refused (ETIMEDOUT/ECONNREFUSED) → a proxy or firewall is blocking Node's outbound" +
      " HTTPS (Node's fetch ignores HTTPS_PROXY by default). TLS error → corporate MITM cert.",
  );
}
