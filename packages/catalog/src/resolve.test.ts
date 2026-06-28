import { describe, expect, it } from "vitest";
import { normalizeCardName } from "./normalize";
import { resolveDecklist } from "./resolve";
import type { BatchLookup } from "./types";

// A fake catalog: maps a few normalized names to scryfall ids.
function fakeLookup(catalog: Record<string, string>): BatchLookup {
  return async (names) => {
    const map = new Map<string, { scryfallId: string; name: string }>();
    for (const n of names) {
      if (catalog[n]) map.set(n, { scryfallId: catalog[n], name: n });
    }
    return map;
  };
}

const CATALOG = fakeLookup({
  [normalizeCardName("Sol Ring")]: "id-sol",
  [normalizeCardName("Forest")]: "id-forest",
  [normalizeCardName("Atraxa, Praetors' Voice")]: "id-atraxa",
  [normalizeCardName("Krenko, Mob Boss")]: "id-krenko",
});

describe("resolveDecklist (US-4)", () => {
  it("sums duplicate body lines by resolved card", async () => {
    const r = await resolveDecklist(`2 Forest\n2 Forest\n1 Sol Ring\n\nKrenko, Mob Boss`, CATALOG);
    expect(r.ok).toBe(true);
    const forest = r.deck!.cards.find((c) => c.scryfallId === "id-forest");
    expect(forest?.qty).toBe(4);
    expect(r.totalCards).toBe(5);
    expect(r.resolvedCount).toBe(5);
  });

  it("flags unresolved lines instead of dropping them", async () => {
    const r = await resolveDecklist(`1 Sol Ring\n1 Totally Fake Card\n\nKrenko, Mob Boss`, CATALOG);
    expect(r.unresolved).toContain("1 Totally Fake Card");
    expect(r.totalCards).toBe(2);
    expect(r.resolvedCount).toBe(1);
    expect(r.ok).toBe(true); // a commander + ≥1 resolved card is still a usable deck
  });

  it("does NOT cross-dedupe: a commander that also appears in the body stays in both zones", async () => {
    const r = await resolveDecklist(`1 Atraxa, Praetors' Voice\n1 Sol Ring\n\nAtraxa, Praetors' Voice`, CATALOG);
    expect(r.ok).toBe(true);
    // body copy is in the library…
    expect(r.deck!.cards.find((c) => c.scryfallId === "id-atraxa")?.qty).toBe(1);
    // …and the commander is in the command zone.
    expect(r.deck!.commanders).toEqual(["id-atraxa"]);
  });

  it("blocks when the commander does not resolve", async () => {
    const r = await resolveDecklist(`1 Sol Ring\n\nNonexistent General`, CATALOG);
    expect(r.ok).toBe(false);
    expect(r.commanderUnresolved).toEqual(["Nonexistent General"]);
    expect(r.blockers.join(" ")).toMatch(/Commander not found/);
  });

  it("blocks when zero body cards resolve", async () => {
    const r = await resolveDecklist(`1 Fake One\n1 Fake Two\n\nKrenko, Mob Boss`, CATALOG);
    expect(r.ok).toBe(false);
    expect(r.resolvedCount).toBe(0);
    expect(r.blockers.join(" ")).toMatch(/No deck cards resolved/);
  });

  it("blocks (with a reason) when no commander is declared", async () => {
    const r = await resolveDecklist(`1 Sol Ring\n10 Forest`, CATALOG);
    expect(r.ok).toBe(false);
    expect(r.blockers.length).toBeGreaterThan(0);
  });
});
