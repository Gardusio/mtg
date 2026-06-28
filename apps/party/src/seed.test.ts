import { describe, expect, it } from "vitest";
import { setupSeededGame } from "./test-helpers";

describe("seeding (US-6)", () => {
  it("builds library/hand/command and sets life with correct secrecy defaults", () => {
    const { state, players } = setupSeededGame(2);
    const allIds = players.map((p) => p.id).sort();

    for (const p of players) {
      const owned = Object.values(state.objects).filter((o) => o.owner === p.id);
      const library = owned.filter((o) => o.zone === "library");
      const hand = owned.filter((o) => o.zone === "hand");
      const command = owned.filter((o) => o.zone === "command");

      expect(library).toHaveLength(20 - 7);
      expect(hand).toHaveLength(7);
      expect(command).toHaveLength(1);

      for (const o of library) expect(o.identityAudience).toEqual([]); // secret even from the owner
      for (const o of hand) expect(o.identityAudience).toEqual([p.id]); // owner-only
      for (const o of command) expect([...o.identityAudience].sort()).toEqual(allIds); // public

      expect(p.labels.find((l) => l.name === "life")?.value).toBe(40);

      // The 20 distinct cards are all present exactly once across hand + library.
      const ids = [...library, ...hand].map((o) => o.card!.scryfallId).sort();
      const expected = Array.from({ length: 20 }, (_, i) => `card-${i}`).sort();
      expect(ids).toEqual(expected);
    }
  });

  it("shuffles the library (not left in natural order)", () => {
    const { state, players } = setupSeededGame(2, 7);
    const lib = Object.values(state.objects)
      .filter((o) => o.owner === players[0].id && o.zone === "library")
      .sort((a, b) => (a.position as number) - (b.position as number))
      .map((o) => Number(o.card!.scryfallId.split("-")[1]));

    const strictlyIncreasing = lib.every((n, i) => i === 0 || n > lib[i - 1]);
    expect(strictlyIncreasing).toBe(false); // a real shuffle would not leave ascending indices
  });
});
