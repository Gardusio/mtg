# MTG Virtual Tabletop

Facilitated multiplayer Magic for four friends over a shared video call — **a table, not a game.**
The app provides the physical affordances of a real tabletop and **enforces nothing**: no rules, no
timing, no targeting, no win conditions. The server enforces only **permission** (who may touch what)
and **secrecy** (who may know what).

> Requirements: [`us_foundation.md`](./us_foundation.md) (iteration 1 — lobby → roll → seed, **built**)
> and [`us_game.md`](./us_game.md) (iteration 2 — the table, not built yet). Technical brief:
> [`architecture.md`](./architecture.md). AI-assistant orientation: [`CLAUDE.md`](./CLAUDE.md).

**Iteration 1 is implemented:** session identity, lobby create/join with reconnect-reclaim, text
decklist import (positional commander convention) resolved against a Scryfall-backed catalog, ready-up,
host start, and the server-authoritative pre-game roll that seeds each seat (library shuffled,
commanders in the command zone, life 40, opening 7) and arranges the table.

## Monorepo layout

```
apps/web      Next.js — lobby, deck import, synced roll reveal, egocentric placed table.
apps/party    Cloudflare Worker + GameRoom Durable Object (PartyServer) — the authority.
packages/shared   TS types + zod schemas (the protocol contract; imported by web AND party).
packages/catalog  Scryfall Oracle Cards → Supabase ingest + the pure decklist resolver.
```

---

# Running it locally

You'll run two dev servers (the Durable Object on `:8787`, the web app on `:3000`) and point the web
app at a **live Supabase** project that holds the card catalog. Deck import queries Supabase
server-side; everything else is local.

## Prerequisites

- **Node ≥ 20** and **pnpm 9** — `npm i -g pnpm@9` (check with `pnpm -v`).
- A free **[Supabase](https://supabase.com)** project (for the card catalog).
- No Cloudflare account needed for local dev — `wrangler dev` runs the Durable Object locally.

## 1. Install

```bash
pnpm install
```

## 2. Create the Supabase project + card catalog

The catalog turns pasted card names into Scryfall ids. You set it up once.

1. **Create a project** at [supabase.com](https://supabase.com) → New project. Wait for it to finish
   provisioning.

2. **Grab your keys** — Project Settings → **API**:
   - **Project URL** → `SUPABASE_URL` (e.g. `https://abcd.supabase.co`)
   - **`anon` `public` key** → `SUPABASE_ANON_KEY` (used by the web app to *read* the catalog)
   - **`service_role` key** → `SUPABASE_SERVICE_ROLE_KEY` (used by the ingest script to *write*; secret —
     never put it in the browser/web env)

3. **Create the table** — Supabase Dashboard → **SQL Editor** → paste and run
   [`packages/catalog/sql/schema.sql`](./packages/catalog/sql/schema.sql). It creates the `cards` table
   and its indexes. (RLS is left disabled so the anon key can read; see the note at the bottom of that
   file if you'd rather enable a read-only policy.)

4. **Ingest the cards** — download Scryfall's *Oracle Cards* bulk export and upsert it:

   ```bash
   cp packages/catalog/.env.example packages/catalog/.env
   # edit packages/catalog/.env → SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY
   pnpm --filter @mtg/catalog ingest
   ```

   This downloads one large JSON file (~30k cards), projects the fields we use, and upserts in batches.
   It takes a minute or two and prints progress. Re-run it weekly or after set releases — there's no
   live Scryfall call in the hot path. Verify in the Supabase Table Editor that `cards` has ~30k rows.

## 3. Configure the web env

```bash
cp apps/web/.env.example apps/web/.env.local
```

Edit `apps/web/.env.local`:

```bash
NEXT_PUBLIC_PARTY_HOST=localhost:8787      # where the Durable Object dev server listens (step 4)
SUPABASE_URL=https://YOUR-PROJECT.supabase.co
SUPABASE_ANON_KEY=your-anon-public-key     # the anon key, NOT the service-role key
```

`SUPABASE_URL`/`SUPABASE_ANON_KEY` are read **server-side** by the `/api/resolve-deck` route only — the
anon key never reaches the browser, and the Durable Object never touches Supabase.

## 4. Run the two dev servers

In two terminals:

```bash
pnpm --filter @mtg/party dev      # → GameRoom Durable Object on http://localhost:8787
pnpm --filter @mtg/web dev        # → web app on http://localhost:3000
```

`wrangler dev` runs the Durable Object locally (SQLite-backed, hibernation on) — no Cloudflare login
needed. PartySocket connects to `localhost` over `ws://` automatically.

## 5. Play it (smoke test the whole flow)

1. Open **http://localhost:3000**, enter a name, click **Create a lobby**. You're seated as host; copy
   the join link.
2. Open the join link in a **second browser / incognito window** (a different session = a second seat).
   Enter a different name.
3. In **each** window, paste a decklist — body, then **one blank line**, then the commander — and click
   **Resolve deck**. With the catalog ingested you'll see `N/N cards resolved`; click **Use this deck**,
   then **Ready up**. A minimal valid list:

   ```
   4 Forest
   4 Island
   4 Swamp
   4 Plains

   Atraxa, Praetors' Voice
   ```

   (No legality is enforced — any list that resolves and declares a commander works. Try a typo to see
   it flagged as unresolved, never silently dropped.)
4. When everyone is ready, the **host** clicks **Start game**. All windows play the same dice roll in
   sync, then the table seats: each seat shows life 40, hand/library counts, and the commander. Close a
   tab and reopen the join link within ~5 minutes to see reconnect-reclaim.

> Two devices on your LAN? Replace `localhost` with your machine's IP in `NEXT_PUBLIC_PARTY_HOST` and
> open `http://<your-ip>:3000` on the other device (and run `next dev -H 0.0.0.0`). A single machine
> with two browser windows is the easiest path.

---

## Verify (tests & typecheck)

```bash
pnpm typecheck                     # tsc --noEmit across all packages
pnpm test                          # vitest across all packages (engine, redaction, roll, seed, parsing, seating)
pnpm --filter @mtg/party test      # one package (also @mtg/catalog, @mtg/shared, @mtg/web)
pnpm --filter @mtg/party exec vitest run src/redact.test.ts   # a single file
```

The pure logic runs under plain Node — no Supabase or Cloudflare needed for the test suite.

## Deploy (later)

```bash
pnpm --filter @mtg/party exec wrangler deploy    # the SQLite-backed Durable Object
# web: build for Cloudflare Pages; set NEXT_PUBLIC_PARTY_HOST (deployed WS origin) + SUPABASE_* env vars.
```

## Troubleshooting

- **“Card catalog is not configured” when resolving a deck** — `apps/web/.env.local` is missing
  `SUPABASE_URL`/`SUPABASE_ANON_KEY`, or you didn't restart `next dev` after editing it.
- **Every card shows as unresolved, but the dashboard shows rows** — Row-Level Security is on with no
  policy, so the **anon key reads zero rows** while the dashboard (service-role) shows them. Supabase
  even warns: *"no RLS policies exist so no data will be returned."* Fix by running the public-read
  policy in `packages/catalog/sql/schema.sql` (or: `create policy "public read cards" on public.cards
  for select to anon, authenticated using (true);`). Run `node scripts/check-cards.mjs` to compare what
  the anon vs service-role key sees.
- **Every card shows as unresolved and the table is genuinely empty** — the ingest didn't finish; re-run
  `pnpm --filter @mtg/catalog ingest` and confirm `cards` has rows.
- **Ingest fails with an auth error** — `packages/catalog/.env` must use the **service_role** key (not
  the anon key), since RLS-disabled writes still need table privileges the service role guarantees.
- **Lobby stuck on “Connecting…”** — the party dev server isn't running, or `NEXT_PUBLIC_PARTY_HOST`
  doesn't match its port (default `localhost:8787`). Restart `next dev` after changing env.
- **Commander images are blank** — only the card *id* is on the client; images lazy-load from Scryfall's
  CDN and never gate anything. A blank card means that id has no CDN image at the expected path.

## The invariants that must hold (architecture.md §16)

- State is broadcast **per-connection** via `viewFor` — never one shared payload.
- The server enforces **permission and secrecy only** — never a game rule, threshold, or win condition.
- **Library identities are never transmitted** (even to the owner); only counts are.
- `Player.session` (the reconnect secret) never appears in a view; `playerId` is a separate public id.
- All randomness (shuffle, dice, roll, seed) is **server-side crypto** in the Durable Object.
- Canonical state is **persisted to DO storage on every mutation** and rehydrated on wake.
