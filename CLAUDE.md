# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this repository is

An **MTG Virtual Tabletop** — a lean platform to play facilitated multiplayer Magic (Commander, 4
players) with friends over a shared Google Meet link.

**Iteration 1 (US-1–US-6) is implemented and tested** (pnpm monorepo, Path A). Iteration 2 (the table
interaction layer, US-7–US-35) is not built yet. The three design docs remain the source of truth:

- `us_foundation.md` — **Iteration 1** requirements (US-1–US-6): identity/session, lobby create/join,
  deck import, ready-up, host start, and the server-authoritative pre-game roll + table seeding. **Built.**
- `us_game.md` — **Iteration 2** requirements (US-7–US-35): the table itself — 19 primitives and
  10 conveniences, under the **"table, not a game"** principle. **Not built.**
- `architecture.md` — the **technical brief** (Path A): how to implement those stories on Cloudflare
  Durable Objects / PartyServer. Names PartyServer/Durable Object APIs whose *shape* is authoritative
  but whose exact signatures must be **verified against current docs at build time** (this was done —
  the code targets `partyserver` 0.5.x).

## Commands

```bash
pnpm install                       # workspace install (needs pnpm 9; `npm i -g pnpm@9`)
pnpm typecheck                     # tsc --noEmit across all packages
pnpm test                          # vitest across all packages
pnpm --filter @mtg/party test      # one package's tests (also @mtg/catalog, @mtg/shared, @mtg/web)
pnpm --filter @mtg/party exec vitest run src/redact.test.ts   # a single test file
pnpm --filter @mtg/party dev       # wrangler dev — the GameRoom Durable Object (localhost:8787)
pnpm --filter @mtg/web dev         # next dev — the lobby/table UI (localhost:3000)
pnpm --filter @mtg/catalog ingest  # one-off Scryfall Oracle Cards → Supabase (needs SUPABASE_* env)
pnpm --filter @mtg/party exec wrangler deploy --dry-run   # validate the worker bundles + DO binding
```

The pure logic (engine, redaction, roll, seed, deck parsing, seating) is unit-tested and runs under
plain Node/vitest — no Cloudflare or Supabase needed. Point `NEXT_PUBLIC_PARTY_HOST` at the wrangler
dev origin to run the two apps together.

## Package map

- `packages/shared` (`@mtg/shared`) — the **protocol contract**: state types, the `Intent` zod union,
  redacted `View`/`ServerMsg`, constants, and pure helpers. Imported by BOTH party and web. Source-only
  (no build step); consumers transpile it. Change this first when changing the protocol.
- `apps/party` (`@mtg/party`) — the **authority**: `GameRoom` Durable Object (thin shell) over a pure
  engine. `engine.ts` (lobby/ready/start/roll/sweep), `seed.ts` (US-6 seeding), `redact.ts` (`viewFor`),
  `rng.ts` (crypto RNG + a seedable test RNG), `GameRoom.ts`/`index.ts` (PartyServer glue), `wrangler.toml`.
- `packages/catalog` (`@mtg/catalog`) — pure `parseDecklist`/`resolveDecklist` (US-4 commander
  convention) + a Supabase-backed lookup + the Scryfall ingest script + `sql/schema.sql`.
- `apps/web` (`@mtg/web`) — Next.js (App Router, Next 14/React 18): landing, lobby room, deck import,
  synced roll reveal, egocentric placed-table stub. `lib/usePartyRoom.ts` is the PartySocket client;
  `app/api/resolve-deck` is the only server-side Supabase caller.

## The governing principle ("table, not a game")

This is the single idea the entire design hangs on, and it must not be eroded:

> The app provides the physical affordances of a real tabletop and **models or enforces nothing** — no
> rules, no timing, no targeting, no turn order, no win conditions, no thresholds. Every Magic mechanism
> *emerges* from players composing primitives by hand, exactly as cardboard, dice, and a pen do.

The test for any proposed feature: *does it prevent or force anything?* If yes, it is modeling a rule and
does not belong. A feature may only **enable** a physical action; it may never **judge** one.

- **Layer 1 — Primitives** (US-7–US-25): the closed, minimal set of physical affordances. Each enforces nothing.
- **Layer 2 — Conveniences** (US-26–US-35): labeled shortcuts that *compose* primitives (e.g. "Scry 2"
  = peek 2 + reorder/move). They are **client-side macros that emit multiple primitive intents**; the
  server has **no convenience endpoints.**

Two generalizations carry most of the model — do **not** special-case around them:
- **`rotation` is a free angle**, not a tapped/untapped boolean. Tap (90°), untap (0°), "phased"/flipped
  (180°) are conventions players agree on; the app assigns no meaning.
- **`labels` are free-form, player-named** `{name, value?, text?}` entries. Counters (+1/+1, loyalty,
  poison, commander tax, life) and annotations are one and the same thing. Don't hard-code counter types.

## Invariants that must never be broken

These come from `architecture.md` §16 and the secrecy model in §5. Treat them as hard constraints:

1. **Permission + secrecy only, never rules.** `applyIntent(state, actor, intent)` enforces *who may
   touch what* (control / public-zone) and *who may know what* (`identityAudience`). It never validates
   legality, timing, targeting, turn order, or win/loss. (See §8 for the exact permission matrix.)
2. **Per-connection redaction.** State is broadcast by iterating connections and calling
   `viewFor(state, thatPlayer)` — **never** a single shared payload. PartyServer's `broadcast()` is only
   safe for fully-public messages (dice results, log lines).
3. **`identityAudience` is the one secrecy mechanism.** The server holds every object's true identity and
   transmits it to a client *iff that client is in the object's `identityAudience`*. This single rule
   subsumes hidden zones, face-down cards, and reveals. Opponents' hidden cards are *not on their client
   at all* — which is why the **Reveal primitive (US-13)** is mandatory.
4. **Library identities are never transmitted** — even to the owner. The owner learns the top N only via
   a transient **Peek (US-19)** response, which is not a state change; the canonical library audience
   stays `{}`. Opponents receive only a **count** for hands and libraries (`hiddenCounts`).
5. **All randomness is server-side** in the Durable Object (`crypto` RNG): shuffles, dice, the pre-game
   roll, mulligan reshuffle.
6. **Persist on every mutation.** Canonical state is written to DO Storage (SQLite) after every change
   and rehydrated in `onStart`, so a 2-hour game survives hibernation/eviction/crash.
7. **No legality validation, ever** (carried from Iteration 1): no 100-card / singleton / color-identity /
   banlist checks at deck import; whatever resolves, loads. Unresolved decklist lines are **flagged,
   never silently dropped.**

## Intended architecture (Path A)

Three cleanly separated responsibilities:

1. **Game authority** — one **`GameRoom` Durable Object per room**, addressed by the 6-char room code
   (`this.name === roomCode`). Holds canonical state, enforces permission + secrecy, emits per-connection
   redacted views. This is the only stateful, hard part. All of Iteration 1 (lobby → roll → seed) runs
   inside the DO; there is no separate lobby service.
2. **Card catalog** — Supabase Postgres, queried **only at deck-import time** to turn pasted names into
   `scryfall_id`s via `resolveDecklist(text)`. The DO never touches Supabase. Built by ingesting
   Scryfall's *Oracle Cards* bulk JSON; re-run weekly or after set releases (no live API in the hot path).
3. **Frontend** — Next.js (React) on Cloudflare Pages; **react-konva** canvas for the table; **PartySocket**
   for the realtime link. Images are **never proxied** — the client builds Scryfall CDN URLs from resolved
   card data and lazy-loads + caches them. Never gate game start on images; gate only on metadata resolution.

### Data flow

`client intents (up)` → Worker → `GameRoom` DO → `per-player redacted View (down)`. Deck import goes
client → Worker → Supabase to resolve names, producing a `ResolvedDeck` (scryfall_ids only) sent to the
DO via the `set_deck` intent.

### Wire protocol

- **Client → server:** a single zod **discriminated union** of `Intent`s (one intent per primitive;
  conveniences emit several). Validate **shape and permission only — never rules.** See `architecture.md` §7.
- **Server → client:** `{type:"view"}` full redacted snapshot (on connect + after every change),
  `{type:"peek"}` private to requester, `{type:"random"}` public, `{type:"error"}`. v1 sends full
  snapshots (state is single-digit-KB JSON); diffing is a later optimization.

## Intended repo layout & stack

When scaffolding, follow `architecture.md` §2–§3:

```
mtg-vtt/
  apps/
    web/        # Next.js app (Cloudflare Pages): lobby + react-konva table; uses PartySocket
    party/      # Worker + GameRoom Durable Object (PartyServer); the authority
  packages/
    shared/     # TS types + zod schemas (Intent, RoomState, View) — imported by web AND party
    catalog/    # Scryfall Oracle Cards -> Supabase ingest; resolveDecklist()
```

- **Monorepo:** pnpm workspaces (turborepo optional). `packages/shared` is *the contract* — both the DO
  and the client import the same `Intent` / `RoomState` / `View` types; one source of truth for the protocol.
- **Pinned choices:** PartyServer on Durable Objects (WebSocket Hibernation on), PartySocket client,
  Next.js on Pages, react-konva, Supabase Postgres, zod for wire validation, server-side `crypto` RNG,
  DO Storage (SQLite) for persistence.
- **Deploy (planned):** `party` via `wrangler deploy` (DO binding + `new_sqlite_classes: ["GameRoom"]`),
  local dev via wrangler/miniflare; `web` on Cloudflare Pages.

## Recommended build order

From `architecture.md` §15 — **start with the spike**, because it proves the only genuinely hard thing:

1. **Spike:** `packages/shared` types + a `GameRoom` DO handling `join`, `move`, `set_audience` (reveal),
   `peek` with `viewFor` redaction + a PartySocket client. **Acceptance:** two browser tabs; tab B cannot
   see tab A's hand identities in the network tab or devtools, and actions feel responsive.
2. Iteration 1 on the DO (session/reconnect, deck import + catalog ingest, ready, start, roll, seed, mulligan).
3. Iteration 2 primitives (US-7–US-25): full intent set + permission checks + log.
4. react-konva table UI + convenience macros (US-26–US-35).
