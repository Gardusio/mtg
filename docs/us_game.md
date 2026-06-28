# MTG Virtual Tabletop — Iteration 2: The Table (Primitive Model)

*Supersedes the previous iteration-2 backlog. Numbering is fresh.*

**Goal:** Build a **table, not a game.** The app provides the physical affordances of a real tabletop and **models or enforces nothing** — no rules, no timing, no targeting, no turn order, no win conditions, no thresholds. Every Magic mechanism *emerges* from players composing primitives by hand, exactly as cardboard, dice, and a pen do in real life.

**The test applied to every story below:** *does it prevent or force anything?* If yes, it is modeling a rule and does not belong. A story may only **enable** a physical action; it may never **judge** one.

**Iteration-2 finish line:** From a seeded table (iteration 1 output), four players can play any Commander game to completion using only these primitives and conveniences, with nothing enforced and a log as the sole record.

---

## The two layers

- **Layer 1 — Primitives.** The complete, minimal set of physical affordances. Each enforces nothing. This set is closed: if a mechanic can't be expressed by composing these, the set is incomplete; if a proposed story names a mechanic, it isn't a primitive.
- **Layer 2 — Conveniences.** Labeled shortcuts that *compose* primitives and still enforce nothing. A "Scry 2" button just peeks 2 cards and lets you drag them — you could peek 50. Conveniences are pure ergonomics; every one is reducible to Layer 1. This is where mechanic-named features live without becoming mechanics.

Mechanisms are never modeled. They are *performed*.

---

## Shared definitions

### Object model

A card, token, or marker:

```
Object {
  id
  owner            // fixed; return-to-owner at cleanup only
  controller       // mutable; permission keys on this
  zone
  position         // {x, y} on the freeform battlefield; index in ordered zones
  rotation         // degrees. 0 = untapped, 90 = tapped, 180 = a "phased"/flipped convention.
                   //   Free angle; the app assigns no meaning to it.
  shownFace        // front | <faceIndex> | back   — which side/face is displayed
  identityAudience // set of players allowed to know this object's TRUE identity
  attachedTo?      // host object id; group moves & rotates together
  labels           // [{ name, value?: int, text?: string }]  player-defined; counters AND annotations
  isToken?
  token?           // { name, pt?, text?, art? } for created objects
}
```

Two fields do the heavy lifting and are worth internalizing:
- **`rotation` is a free angle**, not a tapped/untapped boolean. Tap, untap, and "phased out" are all just conventional angles players agree on. The app never reads it.
- **`identityAudience` is the single, unified secrecy mechanism.** A client may see an object's true identity *iff it is in that object's `identityAudience`* — and that one rule subsumes hidden zones, face-down cards, and reveals (see below). `shownFace` is purely cosmetic (which way it's turned); `identityAudience` is who actually knows what it is.

### Zone taxonomy

- **Public** — true identity visible to all by default: **battlefield, graveyard, exile, stack, command zone**. Anyone may move objects *out of* these (honor system).
- **Hidden** — default `identityAudience = {controller}`: **hand, library**.
- **Personal off-table** — the **Outside-the-Game stash** (companions, wish targets, "sideboard sitting next to you"); per-player, default audience `{owner}`. Move and Peek operate on it like any zone.
- **Ordered** (position meaningful): **library, stack**. Graveyard order tracked loosely. **Unordered:** battlefield (free x/y), exile, hand, command zone, stash.
- **No mana zone, no mana tracker.** Lands sit on the battlefield. Mana is performed, not stored.

### How secrecy actually works (the one piece cardboard physics can't fake)

The server holds every object's true identity and sends it to a client **only if that client is in the object's `identityAudience`.** Everyone else receives `shownFace` with no true identity.

- Card in your hand → audience `{you}` → opponents see a generic back.
- Normal permanent → audience = everyone.
- Face-down morph on the battlefield → `shownFace = back`, audience `{controller}` → controller's client knows it; others see a blank 2/2.
- Reveal → temporarily add players to the audience.

This is why a **Reveal primitive (US-13)** is mandatory and not "just reach across the table": an opponent's hidden cards are *not on your client at all*, so seeing them requires the holder to grant audience. It remains a pure physical primitive ("turn your cards toward player X"), enforcing nothing.

### Permission rule

Act on an **object** iff you **control it** *or* it sits in a **public zone**. **Player labels** are editable only by that player. **Table labels** and **stack reorder** are open to anyone (shared state, honor system). Owner is consulted only for return-to-owner.

### Game state machine (from iteration 1)

```
IN_GAME ──(declaration / all-but-one out)──► ENDED ──(reset)──► seeded IN_GAME
```

---

# Layer 1 — Primitives

## Object primitives

**US-7 — Create object.** Spawn a token or marker with custom identity: name, optional P/T, free text, and Scryfall art or a blank. *Composes into:* tokens, emblems, "ability on the stack" markers, the-monarch object, copies.

**US-8 — Delete object.** Remove a token/marker from existence. *Composes into:* tokens ceasing to exist, cleaning up markers.

**US-9 — Move object.** Move to any zone — free `{x, y}` on the battlefield, top/bottom/index in ordered zones. Move what you control; move *from* public zones regardless of control. *Composes into:* cast, resolve, bounce, draw, mill, discard, exile, reanimate, tuck, flicker, blink — every zone change in Magic.

**US-10 — Set control.** Hand an object to another player; it enters their controlled set, **owner unchanged**. Revert by re-transfer. *Composes into:* all theft (Control Magic, Act of Treason, Bribery's end step).

**US-11 — Rotate.** Set an object's angle freely. *Composes into:* tap (90°), untap (0°), phased-out / "flipped" conventions (180°). The app assigns no meaning.

**US-12 — Set shown face.** Display the front, any other real face (DFC/flip via `card_faces`), or a generic back. *Composes into:* transform (Westvale, MDFC, werewolves, flip planeswalkers, sagas), and the cosmetic half of morph/manifest/foretell.

**US-13 — Set identity audience (reveal).** Choose which players may see an object's true identity, independent of its shown face; holder-initiated, grantable and revocable. *Composes into:* reveal-from-hand, show-to-one-opponent, Thoughtseize/Duress peeks, revealing top of library, fanning your library to a searcher, the secret half of face-down cards.

**US-14 — Attach / detach.** Bind objects so they move and rotate as a group; detach on demand. *Composes into:* auras, equipment, fortifications, "exiled with this" grouping, any physical stacking. No legality checked.

**US-15 — Label object.** Add/remove/set **player-named** markers on an object, each carrying an integer and/or free text. *Composes into:* +1/+1 & −1/−1 counters, loyalty, saga lore, charge/stun/oil, commander tax, granted keywords ("flying till EOT"), temp pumps, "copy of X" notes. Counters and annotations are one thing.

**US-16 — Inspect.** Read any object zoomed (read-only), allowed when its identity is visible to you. Fetches the high-res image on demand. *Enables:* actually reading oracle text — the precondition for play.

## Zone primitives

**US-17 — Reorder zone.** Reorder objects within an ordered zone. Stack is reorderable by **anyone** (honor system, for fixing mistakes). *Composes into:* stacking/responding order, arranging your library after a peek.

**US-18 — Shuffle zone.** Randomize a zone, server-side RNG. *Composes into:* shuffle library, "shuffle into," randomized piles.

**US-19 — Peek.** Privately view the top N or all of a hidden zone you control, then freely reorder or move the cards. *Composes into:* scry, surveil, search-your-library, "look at the top X," fateseal-your-own.

## Player primitives

**US-20 — Label player.** Add/remove/set **player-named** integer/text counters on yourself; editable only by you. **Life is simply the seeded instance** (starts at 40). *Composes into:* life, commander damage (one label per source), poison, energy, experience, monarch flag, the initiative, Ring level. No thresholds, no "21 = loss" — that's the players' job.

## Table primitives

**US-21 — Label table.** Add/remove/set named global counters/text, editable by anyone. *Composes into:* day/night, storm count, turn number, "monarch = Marco," ongoing votes — shared state that isn't object- or player-scoped.

**US-22 — Turn marker.** A passable active-player indicator on the seating ring (from US-6). Enforces nothing about phases or what may be done.

**US-23 — Randomizer.** Server-RNG die roll, coin flip, or random-pick-from-a-set. Reuses the US-6 roller. *Composes into:* coin-flip and dice cards, "choose at random," "discard at random."

**US-24 — Log.** Append-only action feed (moves, labels, control transfers, creates, rolls, life changes). The sole audit trail when someone asks "what just happened?" — high value precisely because nothing is validated. Nearly free; every action already passes through the gateway.

**US-25 — Reset / rematch.** Return objects to owners, reshuffle, re-run the US-6 roll, redraw opening hands — **lobby, seats, and decks intact.** No win detection; the game ends by declaration or all-but-one bowing out.

---

# Layer 2 — Conveniences

*Each reduces entirely to Layer 1 and enforces nothing. All are optional shortcuts.*

**US-26 — Draw N.** Move top N of my library → hand (default 1). *(= US-9 ×N)*

**US-27 — Mill N.** Move top N of my library → graveyard. *(= US-9 ×N)*

**US-28 — Untap all.** Rotate all permanents I control to 0°. *(= US-11 ×many)*

**US-29 — Scry N.** Peek top N, reorder, drag any to the **bottom**. Kept as a named action. *(= US-19 + US-17/9)*

**US-30 — Surveil N.** Peek top N, reorder, drag any to the **graveyard**. Kept as a named action. *(= US-19 + US-9)*

**US-31 — Search own library.** Peek all → move chosen cards anywhere → shuffle. *(= US-19 + US-9 + US-18)*

**US-32 — Duplicate.** Create a new object copying an existing one's identity/art. *(= US-7 seeded from a source)*

**US-33 — Multi-select move.** Apply one Move to a selection of objects (board wipes, mass exile). *(= US-9 batched)*

**US-34 — Mulligan (London).** Shuffle hand into library → draw 7 → bottom N. Repeatable; the first thing after seating. *(= US-18 + US-26 + US-9)*

**US-35 — Label presets.** One-tap labels: `+1/+1`, `loyalty`, `poison`, `commander tax`, and **`CMDR dmg: <player>`** (the commander-damage tracker, as a named player label). Pure shortcuts over US-15 / US-20.

---

## Deliberate non-goals (modeling them would violate the principle)

These stay **verbal over Meet** + existing primitives, by design — not oversights:

- Combat: attacker/blocker declaration, damage assignment (use Rotate + verbal; targeting arrows were cut).
- Priority / response windows / "holding priority."
- Phase & step tracking beyond the active-player marker.
- Targeting and "legal target" anything.
- Win/loss detection and any threshold (21 commander damage, 10 poison, empty-library, "you win the game").
- Triggered/replacement-effect prompting ("don't forget your trigger").
- Deck legality (already a non-goal since iteration 1).
- Concede as a distinct feature (dropped) — a player just leaves or bows out verbally; Reset handles the rematch.

---

## Completeness check — hard cases compose cleanly

- **Teferi's Protection:** Rotate your permanents to 180° (or a `phased` object label) + a `can't be targeted` player label; reverse next turn. No phasing engine.
- **Bribery / Praetor's Grasp:** target player grants you Reveal (US-13) of their library → you Move (US-9) a card out → Set control (US-10) to yourself.
- **Morph / Manifest:** Move face-down (`shownFace = back`, audience `{you}`) → later Set shown face = front + extend audience to reveal.
- **Clones / Populate:** Duplicate (US-32) over Create.
- **Day/Night, storm, monarch, initiative:** Table labels (US-21) and player labels (US-20).
- **Cascade / impulse draw / "exile, may play":** Peek/Move into exile face-up (US-19/9) + a `playable this turn` label.
- **Goad / vote / will-of-the-council:** player/table labels + verbal; no enforcement.

If a future card can't be expressed by composing US-7–US-25, that's the signal a primitive is genuinely missing — not that a convenience is needed.

---

## Technical constraints carried into implementation

- **Freeform battlefield** = `{x, y}` on the react-konva canvas; ordered zones use an index.
- **`identityAudience` is the core server mechanism.** The server holds true identities and gates per-client visibility on audience membership — this single rule implements hidden zones, face-down secrecy, and reveals. Get it right once and all three are correct.
- **`rotation` (free angle)** and **`labels` (player-named counters + text)** are the two unifying generalizations — don't special-case tap or specific counter types.
- **Server-side RNG** for every randomizer (US-18 shuffle, US-23 dice/coin/random-pick, US-34 mulligan reshuffle, US-25 re-roll).
- **Every action emits a log event** (US-24), since all pass through the gateway already.
- **`controller` and `attachedTo`** are first-class on the object model so theft (US-10) and grouping (US-14) need no later migration.