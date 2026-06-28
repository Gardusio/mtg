# MTG Virtual Tabletop — Path A Architecture Spec (Durable Objects / PartyServer)

## How to use this document

This is the **technical brief**. The *requirements* live in two companion docs and are not repeated here:

- `us_foundation.md` — identity, lobby, deck import, ready, pre-game roll (US-1–US-6).
- `us_game.md` — the table: 19 primitives (US-7–US-25) + 10 conveniences (US-26–US-35), under the **table-not-game** principle.

This spec defines **how** Path A implements those stories. Where it names a PartyServer/Durable Object API, treat the *shape* as authoritative and **verify the exact method names against current PartyServer & Cloudflare Durable Objects docs at build time** — the model is stable, signatures drift.

**Governing invariant (inherited, non-negotiable):** the app moves objects and **never judges legality**. The server enforces *permission* (who may touch what) and *secrecy* (who may know what). It never enforces *rules* (timing, targeting, turn legality, win conditions).

---

## 1. Architecture overview

```mermaid
flowchart LR
  subgraph Client["Browser (Next on Cloudflare Pages)"]
    UI["react-konva table + lobby UI"]
    PS["PartySocket (reconnecting WS client)"]
    UI <--> PS
  end

  subgraph CF["Cloudflare"]
    W["Worker entry (routes by room code)"]
    DO["GameRoom Durable Object (one per room)"]
    W --> DO
  end

  subgraph Data["Supabase"]
    PG[("Postgres: card catalog")]
  end

  CDN["Scryfall image CDN"]

  PS <-->|"WebSocket: intents up / redacted views down"| W
  UI -->|"deck import: resolve names"| W
  W -->|"name -> scryfall_id"| PG
  UI -->|"lazy image fetch (cached)"| CDN
```

Three responsibilities, cleanly separated:

1. **Game authority** — one **`GameRoom` Durable Object per room**, addressed by the 6-char room code. Holds canonical state, enforces permission + secrecy, emits a **per-connection redacted view**. This is the only stateful, hard part.
2. **Card catalog** — Supabase Postgres, queried only at **deck-import time** to turn pasted names into `scryfall_id`s. The DO never touches it.
3. **Frontend** — Next/React on Cloudflare Pages; react-konva canvas; PartySocket for the realtime link.

Images are never proxied: the client lazy-loads from Scryfall's CDN and caches (see §13).

---

## 2. Tech stack (pinned)

| Concern | Choice | Notes |
|---|---|---|
| Monorepo | pnpm workspaces (+ turborepo optional) | shared types are the point |
| Realtime authority | **PartyServer** on **Durable Objects** | one DO per room; WebSocket Hibernation on |
| WS client | **PartySocket** | reconnection/buffering built in (covers part of US-1/US-3 reconnect) |
| Frontend | **Next.js (React)** on Cloudflare Pages | |
| Canvas | **react-konva** | freeform battlefield = `{x,y}`; ordered zones = index |
| Catalog DB | **Supabase Postgres** | + Supabase JS client for resolution |
| Wire validation | **zod** | validate message *shape* + permission, never rules |
| IDs | `crypto.randomUUID()` / nanoid | room codes are a separate short alphabet |
| RNG | server-side `crypto` in the DO | shuffles, dice, roll, mulligan |
| Persistence | **DO Storage (SQLite)** | survives hibernation/eviction → long games don't evaporate |

State persistence + hibernation directly solve the "a 2-hour game lives in memory and one crash kills it" fragility flagged earlier: the DO rehydrates from storage on wake.

---

## 3. Repo layout

```
mtg-vtt/
  apps/
    web/                # Next app (Pages). Lobby + react-konva table. Uses PartySocket.
    party/              # Worker + GameRoom Durable Object (PartyServer). The authority.
  packages/
    shared/             # TS types + zod schemas: state, objects, intents, views. Imported by web AND party.
    catalog/            # Scryfall Oracle Cards -> Supabase ingest script; resolveDecklist().
  package.json          # pnpm workspaces
  turbo.json            # optional
```

`packages/shared` is the contract. Both the DO and the client import the same `Intent`, `RoomState`, and `View` types — there is one source of truth for the protocol.

---

## 4. The room Durable Object

One DO instance per room; PartyServer routes by the room code (`this.name === roomCode`). Skeleton (verify exact API):

```ts
// apps/party/src/GameRoom.ts
import { Server, type Connection } from "partyserver";
import type { RoomState, Intent } from "@mtg/shared";
import { applyIntent } from "./engine";       // pure(ish) reducer; enforces permission+secrecy, NOT rules
import { viewFor } from "./redact";

export class GameRoom extends Server {
  state!: RoomState;

  // Rehydrate canonical state after hibernation / eviction / cold start.
  async onStart() {
    this.state = (await this.ctx.storage.get<RoomState>("state")) ?? freshRoom(this.name);
  }

  async onConnect(conn: Connection) {
    // Connection carries {sessionId} (from query string / first message).
    // Map session -> seat (new join or reconnect reclaim). Persist mapping on the connection
    // so it survives hibernation:
    conn.serializeAttachment({ sessionId, playerId });
    this.pushView(conn);                       // send this connection its redacted view
    this.touch();
  }

  async onMessage(conn: Connection, raw: string) {
    const { playerId } = conn.deserializeAttachment();
    const intent = Intent.parse(JSON.parse(raw)); // zod: shape only
    const result = applyIntent(this.state, playerId, intent); // permission-checked; may reject
    if (result.error) return conn.send(err(result.error));
    if (result.peek) return conn.send(peekResult(result.peek)); // peek is private, no broadcast
    if (result.random) this.broadcastRaw(randomResult(result.random)); // dice/coin visible to all
    await this.persistAndBroadcast();
    this.touch();
  }

  async onClose(conn: Connection) {
    const { playerId } = conn.deserializeAttachment();
    markDisconnected(this.state, playerId);
    await this.persistAndBroadcast();
    this.ctx.storage.setAlarm(Date.now() + RECONNECT_GRACE_MS); // free seat if no return
  }

  async alarm() {                              // grace expiry + lobby TTL cleanup
    sweepDisconnectedSeats(this.state);
    if (isEmptyAndStale(this.state)) return this.ctx.storage.deleteAll();
    await this.persistAndBroadcast();
  }

  private async persistAndBroadcast() {
    await this.ctx.storage.put("state", this.state);
    for (const c of this.getConnections()) this.pushView(c); // PER-CONNECTION redacted view
  }
  private pushView(c: Connection) {
    const { playerId } = c.deserializeAttachment();
    c.send(JSON.stringify({ type: "view", view: viewFor(this.state, playerId) }));
  }
}
```

The **one rule that must never be violated:** state is broadcast by iterating connections and calling `viewFor(state, thatPlayer)` — **never** a single shared payload. PartyServer's `broadcast()` helper is only safe for fully-public messages (dice results, log lines), never for state.

---

## 5. Identity & redaction (the heart of Path A)

Secrecy is the single mechanism the whole design hinges on. `identityAudience` on each object answers *who may know what this object truly is.*

### Default audiences by zone

| Zone | Default `identityAudience` | Opponents receive |
|---|---|---|
| battlefield, graveyard, exile, stack, command | **everyone** | full identity |
| hand | **{owner}** | a **count** only (fanned backs) |
| library | **{}** (secret even from owner) | a **count** only |
| stash (outside-the-game) | **{owner}** | nothing |
| any zone, face-down (`shownFace = back`) | **{controller}** | a positioned **back** with no identity |

- **Library is hidden even from its owner.** You don't know your own library order. The owner learns the top N only via **Peek** (US-19), which is a transient private response, not a state change — so the canonical audience stays `{}`.
- **Reveal (US-13)** mutates `identityAudience` (e.g. add everyone, or one opponent). That's the only way an opponent's hidden card becomes visible — there is no "reach across the table," because the bytes were never on their client.

### `viewFor(state, viewer)` contract

Produces the **only** thing a client ever sees:

```ts
interface View {
  phase: RoomState["phase"];
  you: PlayerId;
  players: PlayerPublic[];        // username, seat, role, connected, ready, public labels (life, cmdr dmg, poison...)
  seatingRing: PlayerId[];
  activePlayer?: PlayerId;
  objects: ObjectView[];          // see redaction below
  hiddenCounts: { owner: PlayerId; zone: Zone; count: number }[]; // opponents' hands, all libraries
  tableLabels: Label[];
  log: LogEvent[];                // recent N
  roll?: RollView;                // during ROLLING
}

interface ObjectView {
  id; zone; controller; position; rotation; shownFace; labels; attachedTo?;
  identity?: { scryfallId?: string; token?: TokenFace }; // OMITTED unless viewer ∈ audience
}
```

Algorithm:

```
for each object o in state.objects:
  if o.zone is library: contribute to hiddenCounts[(owner,library)]; emit nothing else
  else if o.zone is hand:
       if viewer == owner: emit ObjectView WITH identity
       else: contribute to hiddenCounts[(owner,hand)]
  else if o.zone is stash:
       if viewer == owner: emit WITH identity; else emit nothing
  else (public zone):
       emit ObjectView; include identity IFF viewer ∈ o.identityAudience
```

The server holds full truth; the client is *structurally incapable* of seeing hidden identities because they are never transmitted. This is the property the spike must prove (§16).

---

## 6. Data model (canonical, server-side)

```ts
type PlayerId = string;   // derived from the ephemeral session
type ObjectId = string;
type RoomCode = string;   // 6 chars, unambiguous alphabet

type Zone =
  | "battlefield" | "graveyard" | "exile" | "stack" | "command" // public
  | "hand" | "library"                                          // hidden
  | "stash";                                                     // personal off-table

type Facing = "front" | "back" | number;     // number = face index (DFC/flip via card_faces)
type Position = number | { x: number; y: number }; // index in ordered zones; coords on battlefield

interface Label { name: string; value?: number; text?: string; } // player-defined; counter AND/OR note

interface GameObject {
  id: ObjectId;
  owner: PlayerId;                 // fixed; return-to-owner only
  controller: PlayerId;            // mutable; permission keys on this
  zone: Zone;
  position: Position;
  rotation: number;                // degrees; app assigns NO meaning (tap=90 by convention)
  shownFace: Facing;
  identityAudience: PlayerId[];    // who may know the true identity
  attachedTo?: ObjectId;           // group moves+rotates together
  labels: Label[];
  card?: { scryfallId: string };   // a real resolved card
  token?: { name: string; pt?: string; text?: string; art?: string }; // created object
}

interface Player {
  id: PlayerId;
  session: string;                 // reconnect token (sessionStorage on client)
  username: string;
  seat: number;                    // 0..3
  role: "host" | "guest";
  connected: boolean;
  ready: boolean;
  deck?: ResolvedDeck;
  labels: Label[];                 // life is just labels[{name:"life"}] seeded to 40; cmdr dmg/poison/etc.
}

interface ResolvedDeck {
  cards: { scryfallId: string; qty: number }[];
  commanders: string[];            // 1–2 scryfall_ids
}

interface RoomState {
  code: RoomCode;
  phase: "OPEN" | "ROLLING" | "IN_GAME" | "ENDED";
  hostId: PlayerId;
  players: Record<PlayerId, Player>;
  seatingRing: PlayerId[];         // clockwise order from the roll
  activePlayer?: PlayerId;
  objects: Record<ObjectId, GameObject>;
  tableLabels: Label[];            // day/night, storm, monarch...
  roll?: { results: Record<PlayerId, number>; order: PlayerId[] };
  log: LogEvent[];
  lastActivity: number;
}

interface LogEvent { t: number; actor: PlayerId; text: string; } // append-only (US-24)
```

---

## 7. Wire protocol

### Client → server (intents)

A zod discriminated union. Lobby/setup first, then the primitives (one intent per primitive; conveniences are client-side macros that emit multiple intents).

```ts
type Intent =
  // --- lobby / setup (iteration 1) ---
  | { t: "join"; session: string; username: string }
  | { t: "set_deck"; deck: ResolvedDeck }                 // commander convention resolved client-side at import
  | { t: "set_ready"; ready: boolean }
  | { t: "start_game" }                                   // host only -> ROLLING -> roll -> seed -> IN_GAME
  | { t: "mulligan"; bottom: ObjectId[] }                 // US-34: reshuffle, draw 7, bottom N
  // --- object primitives (US-7..US-16) ---
  | { t: "create"; spec: TokenSpec; zone: Zone; position?: Position }
  | { t: "delete"; id: ObjectId }
  | { t: "move"; id: ObjectId; zone: Zone; position?: Position; facing?: Facing }
  | { t: "set_control"; id: ObjectId; to: PlayerId }
  | { t: "rotate"; id: ObjectId; degrees: number }
  | { t: "set_face"; id: ObjectId; face: Facing }
  | { t: "set_audience"; id: ObjectId; audience: PlayerId[] }   // reveal
  | { t: "attach"; id: ObjectId; host: ObjectId | null }        // null = detach
  | { t: "label_object"; id: ObjectId; op: "set"|"inc"|"remove"; label: Label }
  // inspect (US-16) is client-only: zoom an image the client already legitimately has.
  // --- zone primitives (US-17..US-19) ---
  | { t: "reorder"; zone: Zone; ownerScope: PlayerId; order: ObjectId[] }
  | { t: "shuffle"; zone: Zone }                            // own library; server RNG
  | { t: "peek"; zone: Zone; n: number | "all" }            // PRIVATE response only
  // --- player / table (US-20..US-21) ---
  | { t: "label_player"; op: "set"|"inc"|"remove"; label: Label }  // own labels only
  | { t: "label_table"; op: "set"|"inc"|"remove"; label: Label }
  // --- table ops (US-22..US-25) ---
  | { t: "pass_turn" }                                     // advance activePlayer along ring
  | { t: "randomize"; kind: "die"|"coin"|"pick"; params?: unknown } // result broadcast to all
  | { t: "reset_game" };                                   // rematch: return, reshuffle, re-roll, redraw
```

### Server → client

```ts
type ServerMsg =
  | { type: "view"; view: View }            // full redacted snapshot; sent on connect + after every change
  | { type: "peek"; cards: ObjectView[] }   // private, to requester only
  | { type: "random"; result: RandomResult }// public
  | { type: "error"; code: string; msg: string };
```

v1 sends a **full redacted snapshot** after each change — state is small (≤4 decks, a few hundred objects; single-digit-KB JSON). Diffing is a later optimization, not a v1 concern.

---

## 8. Permission model (checked) vs rules (never checked)

`applyIntent(state, actor, intent)` enforces exactly this and nothing more:

- **Object actions** (`move`, `rotate`, `set_face`, `label_object`, `attach`, `set_audience`, `delete`): allowed iff `actor === object.controller` **or** the object sits in a **public zone**.
- **`set_control`**: actor must currently control the object (you give away what you hold).
- **`label_player`**: own labels only (`label` applies to `actor`).
- **`reorder`/`shuffle`/`peek`**: own hidden zones; **stack reorder is open to anyone** (honor system).
- **`label_table`, `randomize`**: anyone.
- **`start_game`**: host only, and only when all seated+connected players are `ready` (snapshot-checked → no race).

Everything else — whether a move is "legal," whether it's your turn, whether a target is valid, whether 21 commander damage means a loss — is **not checked**. Permission protects against technical/accidental cross-control; it is not a rules engine.

---

## 9. Room lifecycle

- **Connect / reconnect:** client opens PartySocket to `/parties/main/<roomCode>` carrying its `session`. The DO maps `session → seat`. If the session already owns a seat → **reclaim it** intact (deck, ready, role); else seat a new player (reject if full / not `OPEN` / username taken). `serializeAttachment({sessionId, playerId})` so the mapping survives hibernation.
- **Hibernation:** use the Hibernation WebSocket API so idle rooms evict from memory while connections stay open; `onStart` rehydrates `state` from storage. Persist on every mutation.
- **Grace + TTL:** on `onClose`, mark disconnected and set a DO **alarm** at `now + RECONNECT_GRACE_MS (~5 min)`; the alarm frees abandoned seats and `deleteAll()`s an empty, stale room.
- **Phases:** `OPEN → ROLLING → IN_GAME → ENDED → (reset) IN_GAME`. New joins only in `OPEN`; reconnect works in every phase.

---

## 10. Lobby → roll → seed (iteration 1 on the DO)

All of US-1–US-6 run inside the DO; no separate lobby service.

1. **OPEN:** players `join`, `set_deck`, `set_ready`. Host sees all seats.
2. **start_game** (host, all ready): phase → **ROLLING**. The DO generates one die per player with server `crypto` RNG, **re-rolls ties among tied players only**, derives `seatingRing` (descending = clockwise) and `activePlayer` (highest). Broadcasts a `roll` view for the synced, non-interactive reveal animation.
3. **Seed** (after reveal): for each player — shuffle library (server RNG), put commander(s) in `command`, set `life` label = 40, draw 7. Phase → **IN_GAME**.
4. **mulligan (US-34):** before play, reshuffle hand into library, draw 7, bottom N.

---

## 11. Card catalog & deck import

- **Ingest (one-off + occasional):** `packages/catalog` downloads Scryfall **Oracle Cards** bulk JSON, projects the fields we use (`oracle_id`, `name` (+ normalized), `set`, `collector_number`, `image_uris`, `card_faces`, `layout`, `type_line`, `color_identity`) into a Supabase `cards` table; index `lower(name)`. Re-run weekly or after set releases — no live API in the hot path.
- **Resolve (at import):** a Worker/Next route runs `resolveDecklist(text)`: parse `<qty> <name>` lines; the commander convention is **body → one blank line → commander (1–2 lines)**, with the `Commander`/`Commander:` header accepted as a fallback delimiter; normalized exact match; **unresolved lines flagged, never dropped**; no legality validation; default printing. Output `ResolvedDeck`, sent to the DO via `set_deck`. The DO stores `scryfall_id`s only and never queries Supabase itself.

---

## 12. Images

Not in bulk data and never proxied. The client holds `scryfall_id`s; it builds Scryfall CDN URLs from the resolved card data and **lazy-loads + caches**: prefetch own deck (card-back + opening 7 + commanders first) at idle priority; opponents' cards load on reveal (enforced naturally — you only get their `identity` when in audience). `normal` res on the table, `large`/`png` on demand for the zoom overlay (US-16). Never gate anything on images.

---

## 13. Frontend notes

- **PartySocket** connection per room; on `view` messages, replace local view state (it's already redacted — the client renders exactly what it's allowed to know).
- **react-konva** table: objects are images at `{x,y}` with `rotation`; ordered zones (library/stack) render as stacks by index; hidden piles render from `hiddenCounts` as fanned/stacked backs. Konva layers map to z-order. Manage an `Map<url, HTMLImageElement>` cache + an idle prefetch queue.
- **Conveniences are client macros:** "Scry 2" = `peek 2` then `reorder`/`move`; "Draw" = `move` top-of-library→hand; "Untap all" = many `rotate`→0. They emit primitive intents; the server has no convenience endpoints.
- Egocentric rendering: the viewer is always at the bottom; seating is the cyclic `seatingRing` rotated to put `you` first.

---

## 14. Deployment & env

- **party:** Cloudflare Worker with a Durable Object binding + SQLite migration (`new_sqlite_classes: ["GameRoom"]`) in `wrangler` config. `wrangler deploy`. Local dev via wrangler/miniflare.
- **web:** Cloudflare Pages (Next). Env: party WS origin, Supabase URL + anon key (catalog reads only).
- **Supabase:** one project; `cards` table + ingest. No Auth, no RLS needed (identity is ephemeral and lives in the DO).
- **Cost:** SQLite-backed DOs are on the Workers Free plan; expect ~$0 at four-friends scale, $5/mo floor only if you cross it.

---

## 15. Recommended build order

1. **Spike (proves the only hard thing).** `packages/shared` types + a `GameRoom` DO handling `join`, `move`, `set_audience` (reveal), `peek`, with `viewFor` redaction, and a PartySocket client. **Acceptance:** two browser tabs; tab B cannot see tab A's hand identities in the network tab or devtools; actions feel responsive. If this feels good, the rest is downhill.
2. **Iteration 1 on the DO:** session/reconnect, deck import + catalog ingest, ready, host start, roll, seed, mulligan.
3. **Iteration 2 primitives (US-7–US-25):** the full intent set + permission checks + log.
4. **react-konva table UI + convenience macros (US-26–US-35).**

---

## 16. Invariants Claude Code must not break

- State is broadcast **per-connection via `viewFor`** — never one shared payload.
- The server enforces **permission and secrecy only**; it never enforces a game rule, threshold, or win condition.
- **Library identities are never transmitted** (even to the owner) except as a transient `peek` response.
- `rotation` is a free angle and `labels` are free-form, player-named — **do not** special-case tap or specific counter types.
- All randomness (shuffle, dice, roll, mulligan) is **server-side** in the DO.
- Canonical state is **persisted to DO storage on every mutation** and rehydrated in `onStart`.