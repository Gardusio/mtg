import { describe, expect, it } from "vitest";
import { startGame } from "./engine";
import { makeTestRng } from "./rng";
import { openReadyState, scriptedRng } from "./test-helpers";

describe("startGame roll (US-6)", () => {
  it("re-rolls only the tied players until every die is distinct", () => {
    const { state, players } = openReadyState(3);
    // p0=5, p1=5 (tie), p2=9 → re-roll p0,p1 → 2, 7 → distinct.
    startGame(state, scriptedRng([5, 5, 9, 2, 7]), 1000);
    const roll = state.roll!;
    expect(new Set(Object.values(roll.results)).size).toBe(3); // all distinct
    expect(roll.results[players[2].id]).toBe(9);
    expect(roll.results[players[1].id]).toBe(7);
    expect(roll.results[players[0].id]).toBe(2);
    expect(roll.order).toEqual([players[2].id, players[1].id, players[0].id]);
  });

  it("highest die becomes the starting/active player and the clockwise ring", () => {
    const { state, players } = openReadyState(3);
    startGame(state, scriptedRng([3, 7, 5]), 1000); // no ties
    expect(state.phase).toBe("ROLLING");
    expect(state.roll!.order).toEqual([players[1].id, players[2].id, players[0].id]);
    expect(state.activePlayer).toBe(players[1].id);
    expect(state.seatingRing).toEqual(state.roll!.order);
  });

  it("schedules the reveal alarm and keeps the result server-authoritative", () => {
    const { state } = openReadyState(2);
    startGame(state, scriptedRng([4, 9]), 5000);
    expect(state.alarms.some((a) => a.kind === "reveal")).toBe(true);
    expect(state.roll!.revealAt).toBeGreaterThan(5000);
  });

  it("produces a strictly-descending permutation for many random seeds (solo allowed)", () => {
    for (let seed = 0; seed < 25; seed++) {
      const { state, players } = openReadyState(4);
      startGame(state, makeTestRng(seed), 1000);
      const order = state.roll!.order;
      expect(new Set(order)).toEqual(new Set(players.map((p) => p.id)));
      for (let i = 1; i < order.length; i++) {
        expect(state.roll!.results[order[i - 1]]).toBeGreaterThan(state.roll!.results[order[i]]);
      }
    }
  });
});
