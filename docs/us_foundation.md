# MTG Virtual Tabletop — Iteration 1: Foundation User Stories

**Goal:** A lean platform to play facilitated (no-rules-engine) multiplayer Magic with friends. Iteration 1 covers everything up to a seeded, arranged table — identity, lobby, deck import, readiness, and the pre-game roll. Gameplay interactions are explicitly out of scope and deferred to iteration 2.

**Iteration-1 finish line:** Host clicks Start → server-authoritative dice roll → automatic synced reveal → each seat is seeded (library shuffled, commander(s) in command zone, life 40, opening 7 drawn) and the table is arranged by the roll. No gameplay actions yet.

---

## Shared definitions

These concepts are referenced across multiple stories; defined once here to avoid repetition.

- **Session** — Ephemeral identity issued when a username is entered. A UUID held client-side in `sessionStorage`, mapped server-side to one seat. Lives for the lobby's lifetime and survives socket reconnect. No account, no cross-device persistence.
- **Seat** — A player's slot in a lobby: `{ session, username, deck?, commanders[]?, ready, connection: connected | disconnected, role: host | guest }`.
- **Lobby** — `{ id (6-char code), seats (≤4), state: OPEN | ROLLING | IN_GAME, hostSeat, createdAt, lastActivityAt }`.
- **Reconnect grace** — A disconnected seat is retained ~5 minutes before being freed. Reconnecting within the window reclaims it intact (deck, ready flag, role).
- **Lobby TTL** — A lobby is destroyed when all seats are disconnected past grace, or after an idle timeout.

### Lobby state machine

```
OPEN ──(host Start, all ready)──► ROLLING ──(reveal complete, seats seeded)──► IN_GAME
```

- New joins are accepted only in `OPEN`.
- Reconnect to an existing seat works in every state, including mid-roll.

---

## US-1 — Choose username & establish session

> As a user, I enter a display name and receive a stable session identity so I can be tracked across reconnects without an account.

**Acceptance criteria**
- Entering a non-empty username (trimmed, 1–20 printable characters) issues a session token and stores it client-side.
- Username format is validated only here; in-lobby uniqueness is enforced at join (US-3).
- Reloading with a valid stored token keeps the same session; if it still maps to a live seat, the user is offered the option to rejoin.

**Rejected**
- Empty / whitespace-only username (inline error).

**Out of scope**
- Passwords, cross-device persistence, renaming mid-game.

---

## US-2 — Create a lobby

> As a host, I open a new lobby and get a shareable id so I can invite friends.

**Acceptance criteria**
- Creating a lobby produces a unique 6-character id (collision-checked), state `OPEN`, with the creator seated as **host** in seat 1.
- The id and a join URL containing it are displayed and copyable.
- Capacity is 4 seats. The host sees all seats with username, deck status, ready state, and connection state.
- Starting life is fixed at **40** for v1.

**Out of scope**
- Lobby names, passwords, public listing, configurable format/life.

---

## US-3 — Join a lobby

> As a user, I join an existing lobby by id, or reclaim my seat after a disconnect.

**Acceptance criteria**
- Submitting a valid id for an `OPEN` lobby with a free seat and no username collision seats the user as a **guest**; all members see the new seat appear.
- A join URL prefills the id (still requires the user's username/session).
- **Reconnect:** if the user already holds a session token bound to a seat in this lobby, returning reclaims that seat rather than taking a new one.

**Rejected (distinct messages)**
- Id not found.
- Lobby full.
- Lobby already `ROLLING` / `IN_GAME` (game started).
- Username taken in this lobby.

**Out of scope**
- Spectators, mid-game join.

---

## US-4 — Import a deck

> As a user in a lobby, I paste a text decklist and play with that deck; the commander is declared by a positional convention and resolved against the local card database.

### Commander convention

The commander is **positional**, not selected via UI: **deck body, one blank line, then the commander.**

**Parsing contract**
- The body is **contiguous**, one card per line (`<qty> <name>`), with **no blank lines inside the body**.
- A **single blank line** terminates the body; everything after it is the commander block.
- The commander block is **1 line** (single commander) or **2 lines** (partners), one name per line. Quantity is forced to 1 and ignored if present.
- The paste is right-trimmed before locating the separator, so trailing blank lines don't matter.
- Commander cards go to the **command zone** and are **not** added to the library — even if the same name appears in the body. Parsing is literal; there is no cross-boundary dedupe.
- **Header fallback (option b):** an explicit `Commander` / `Commander:` marker line is also accepted as the commander delimiter when present, falling back to the positional rule otherwise. This lets most real exports paste without reformatting.

### Resolution & feedback

- Names resolve against the **local card DB** by normalized exact match. The DB is built from Scryfall's *Oracle Cards* bulk export (default printing per card).
- Duplicate body lines sum their quantities.
- The result shows total cards, resolved count, and a list of **unresolved / ambiguous lines** so the user can fix typos. Unresolved lines are **flagged, never silently dropped**.
- Set-code suffixes (e.g. `(C21)`) are ignored in v1.
- **No legality validation** — no 100-card, singleton, color-identity, or banlist checks. Whatever resolves, loads.
- The deck is replaceable while the lobby is `OPEN`. Replacing it clears the seat's ready flag (US-5).
- Stored on the seat as `{ card_id, qty }[]` plus `commanders[]`.

**Blocks readiness**
- No blank-line / header separator present (no commander declared).
- Commander line(s) fail to resolve.
- More than 2 commander lines.
- Empty paste, or zero resolved cards.

**Out of scope**
- Link import (Moxfield/Archidekt APIs), art/printing selection, saved decks, sideboards (parsed then ignored), companions.

---

## US-5 — Ready up & host starts

> As a user I signal readiness; as host I start the game once everyone is ready, handing off to the pre-game roll.

**Acceptance criteria**
- **Ready** is enabled only when the seat has a resolved deck with a commander. Toggling it is visible to all members.
- A user can un-ready while the lobby is `OPEN`. Replacing the deck auto-clears the ready flag.
- The host's **Start** is enabled only when all seated, connected players are Ready. **Solo is allowed** (a single ready player can start).
- Start runs against the current snapshot: if state changed (someone joined or un-readied), Start is rejected and re-evaluated — no race.
- On Start, the lobby transitions `OPEN → ROLLING` and hands off to US-6. (Seeding happens in US-6, after the reveal — not here.)
- Once past `OPEN`, no new joins are accepted; reconnect to existing seats still works.

**Out of scope**
- Mulligans, the table interaction layer itself.

---

## US-6 — Pre-game roll & table placement

> As a player, after the host starts I see an automatic dice roll that sets turn order and seating, then the table appears arranged accordingly.

**Acceptance criteria**
- The roll is **server-authoritative** — the server generates one die result per player so the outcome cannot be influenced client-side. Clients only animate the result the server pushes.
- Results produce a **single ranking**: highest die = starting player; the descending order becomes the **clockwise seating ring**. That one permutation defines both turn order and relative placement.
- **Ties re-roll among the tied players only**, repeating until broken.
- The reveal is **automatic and non-interactive** — no "click to roll." All clients play the same animation, in sync, from the server's result.
- After the reveal completes, the server **seeds** each seat — library shuffled, commander(s) in the command zone, life = 40, opening hand of 7 drawn — and the lobby transitions `ROLLING → IN_GAME`, table arranged per the ring.
- Rendering is **egocentric** (each player sees themselves at the bottom), so placement is fully captured by the cyclic order; no absolute seat coordinates are needed.
- A player reconnecting mid-roll sees the current roll state or the placed table.

**Out of scope**
- Any gameplay interaction after the table is seeded (iteration 2).

---

## Global non-goals for iteration 1

- Rules enforcement of any kind.
- The table UI / interaction layer (drag, tap, zone moves, life updates).
- Mulligans.
- Link or art/printing import.
- Accounts or any durable persistence.
- Spectators.
- Mid-game join.
- In-app chat (Google Meet covers voice/video, shared as a pasted link).

---

## Technical constraints carried into implementation

Not user stories, but decisions already made that shape the above and should not be re-litigated during build:

- **Stack:** NestJS WebSocket gateway (socket.io adapter) with **authoritative in-memory game state** (one socket.io room per lobby, no database for game/lobby state in v1). Frontend in React with **react-konva** for the table canvas.
- **Card data:** Local DB built from Scryfall's *Oracle Cards* bulk JSON ingested into Postgres (projected fields + indexed normalized name; keep `layout` and `card_faces` for future double-faced rendering). Refresh weekly or after set releases — no live API dependency in the hot path.
- **Images:** Not in bulk data. Reference image URIs from Scryfall's CDN (`cards.scryfall.io`, not rate-limited); **lazy-load and cache**. Prefetch only the local player's own deck (card-back + opening 7 + commanders first); opponents' cards load on reveal, enforced by the hidden-information model. Never gate game start on images — gate on metadata resolution only.
- **Hidden information:** The server holds full state and broadcasts **per-player redacted views** (opponents' hands and library order are never sent to the client). This constraint is why opponent deck images cannot be preloaded.