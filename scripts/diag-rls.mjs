// Compare the cards table as seen by the anon key (web) vs the service-role key (ingest), and
// confirm both env files target the same project. Run from repo root: node scripts/diag-rls.mjs

import { readFileSync } from "node:fs";

function loadEnv(path) {
  const env = {};
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "").trim();
  }
  return env;
}

const web = loadEnv("apps/web/.env.local");
const cat = loadEnv("packages/catalog/.env");

console.log("web  SUPABASE_URL =", web.SUPABASE_URL);
console.log("cat  SUPABASE_URL =", cat.SUPABASE_URL);
console.log("same project?     =", web.SUPABASE_URL === cat.SUPABASE_URL ? "YES" : "NO  ← mismatch!");

async function count(url, key, label) {
  try {
    const res = await fetch(`${url.replace(/\/+$/, "")}/rest/v1/cards?select=id&limit=1`, {
      headers: { apikey: key, Authorization: `Bearer ${key}`, Prefer: "count=exact" },
    });
    console.log(`${label}: HTTP ${res.status}, count = ${res.headers.get("content-range")}`);
  } catch (e) {
    console.log(`${label}: error ${e.cause ?? e}`);
  }
}

console.log();
await count(web.SUPABASE_URL, web.SUPABASE_ANON_KEY, "anon key (web)         ");
await count(cat.SUPABASE_URL, cat.SUPABASE_SERVICE_ROLE_KEY, "service-role key (cat) ");
