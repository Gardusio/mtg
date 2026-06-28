// POST { text } → resolve a pasted decklist against the Supabase card catalog (US-4).
// Runs server-side; the Durable Object never queries Supabase (architecture §1, §11).

import { createSupabaseLookup, resolveDecklist, type ResolveResult } from "@mtg/catalog";
import { createClient } from "@supabase/supabase-js";

export async function POST(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  const text = (body as { text?: unknown })?.text;
  if (typeof text !== "string") {
    return Response.json({ error: "Expected a `text` decklist string." }, { status: 400 });
  }

  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_ANON_KEY;
  if (!url || !key) {
    return Response.json(
      { error: "Card catalog is not configured (SUPABASE_URL / SUPABASE_ANON_KEY)." },
      { status: 500 },
    );
  }

  const client = createClient(url, key);
  const result: ResolveResult = await resolveDecklist(text, createSupabaseLookup(client));
  return Response.json(result);
}
