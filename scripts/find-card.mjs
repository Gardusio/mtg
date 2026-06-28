import { readFileSync } from "node:fs";
const env = {};
for (const l of readFileSync("apps/web/.env.local", "utf8").split(/\r?\n/)) {
  const m = l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "").trim();
}
const base = env.SUPABASE_URL.replace(/\/+$/, "");
const h = { apikey: env.SUPABASE_ANON_KEY, Authorization: `Bearer ${env.SUPABASE_ANON_KEY}` };

async function q(label, filter) {
  const rows = await (await fetch(`${base}/rest/v1/cards?${filter}&select=name,name_normalized,layout`, { headers: h })).json();
  console.log(`\n${label}:`);
  for (const r of rows) console.log(`  ${JSON.stringify(r.name)}  [${r.layout}]`);
}

await q("'barrow-downs' anywhere", "name_normalized=ilike.*barrow-downs*");
await q("'barrow' + 'down' (typo-tolerant)", "name=ilike.*barrow*down*");
