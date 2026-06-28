// Shared helpers for the engine/redact/seed/roll tests.

import { ROLL_REVEAL_MS, type Player, type ResolvedDeck, type RoomState } from "@mtg/shared";
import { applyIntent, completeReveal, freshRoom, handleJoin } from "./engine";
import { makeTestRng, type Rng } from "./rng";

export function fakeDeck(bodyCount: number, commanders: string[]): ResolvedDeck {
  const cards = [];
  for (let i = 0; i < bodyCount; i++) cards.push({ scryfallId: `card-${i}`, qty: 1 });
  return { cards, commanders };
}

/** A scripted RNG whose dice come from a queue, then fall back to distinct increasing values. */
export function scriptedRng(dieQueue: number[]): Rng {
  let i = 0;
  return {
    int: () => 0,
    rollDie: () => {
      const v = i < dieQueue.length ? dieQueue[i] : 100 + i;
      i++;
      return v;
    },
    shuffle: <T>(a: readonly T[]): T[] => a.slice(),
  };
}

/** Build an OPEN lobby with `n` ready players (decks loaded), ready to be started. */
export function openReadyState(n: number): { state: RoomState; players: Player[] } {
  const rng = makeTestRng(1);
  const state = freshRoom("ABC234");
  const now = 1000;
  const players: Player[] = [];
  for (let i = 0; i < n; i++) {
    const res = handleJoin(state, `sess-${i}`, `Player${i}`, i === 0, now);
    if (!res.player) throw new Error(`join ${i} failed: ${res.error}`);
    players.push(res.player);
  }
  for (let i = 0; i < n; i++) {
    applyIntent(state, players[i].id, { t: "set_deck", deck: fakeDeck(20, [`cmd-${i}`]) }, rng, now);
    applyIntent(state, players[i].id, { t: "set_ready", ready: true }, rng, now);
  }
  return { state, players };
}

export interface Setup {
  state: RoomState;
  players: Player[];
  rng: Rng;
}

/** Build a fully seeded IN_GAME state with `n` players (default 2), 20-card decks, 1 commander each. */
export function setupSeededGame(n = 2, seed = 42): Setup {
  const rng = makeTestRng(seed);
  const state = freshRoom("ABC234");
  const now = 1000;
  const players: Player[] = [];
  for (let i = 0; i < n; i++) {
    const res = handleJoin(state, `sess-${i}`, `Player${i}`, i === 0, now);
    if (!res.player) throw new Error(`join ${i} failed: ${res.error}`);
    players.push(res.player);
  }
  for (let i = 0; i < n; i++) {
    applyIntent(state, players[i].id, { t: "set_deck", deck: fakeDeck(20, [`cmd-${i}`]) }, rng, now);
    applyIntent(state, players[i].id, { t: "set_ready", ready: true }, rng, now);
  }
  applyIntent(state, players[0].id, { t: "start_game" }, rng, now);
  completeReveal(state, rng, now + ROLL_REVEAL_MS);
  return { state, players, rng };
}
