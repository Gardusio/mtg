import { describe, expect, it } from "vitest";
import { viewFor } from "./redact";
import { setupSeededGame } from "./test-helpers";

describe("viewFor redaction (the secrecy invariant)", () => {
  it("never emits any library object — not even to its owner", () => {
    const { state, players } = setupSeededGame(2);
    for (const p of players) {
      const view = viewFor(state, p.id);
      expect(view.objects.filter((o) => o.zone === "library")).toHaveLength(0);
    }
    // …but the owner's library size is reported as a count.
    const view0 = viewFor(state, players[0].id);
    const lib = view0.hiddenCounts.find((h) => h.owner === players[0].id && h.zone === "library");
    expect(lib?.count).toBe(20 - 7); // 20-card deck, opening hand of 7
  });

  it("hides an opponent's hand identities (count only), reveals the viewer's own hand", () => {
    const { state, players } = setupSeededGame(2);
    const [alice, bob] = players;
    const bobView = viewFor(state, bob.id);

    // Bob sees no objects belonging to Alice's hand…
    const aliceHandObjs = bobView.objects.filter((o) => o.zone === "hand" && o.owner === alice.id);
    expect(aliceHandObjs).toHaveLength(0);
    // …only a count.
    const aliceHandCount = bobView.hiddenCounts.find((h) => h.owner === alice.id && h.zone === "hand");
    expect(aliceHandCount?.count).toBe(7);

    // Bob sees his OWN 7 hand cards, each with identity, audience = just Bob.
    const bobHand = bobView.objects.filter((o) => o.zone === "hand" && o.owner === bob.id);
    expect(bobHand).toHaveLength(7);
    for (const o of bobHand) expect(o.identity?.scryfallId).toBeTruthy();
    // Bob's own hand is NOT reported as a hidden count to himself.
    expect(bobView.hiddenCounts.find((h) => h.owner === bob.id && h.zone === "hand")).toBeUndefined();
  });

  it("makes commanders public to everyone (command zone carries identity)", () => {
    const { state, players } = setupSeededGame(2);
    const [alice, bob] = players;
    const bobView = viewFor(state, bob.id);
    const aliceCommanders = bobView.objects.filter((o) => o.zone === "command" && o.owner === alice.id);
    expect(aliceCommanders.length).toBeGreaterThan(0);
    for (const o of aliceCommanders) expect(o.identity?.scryfallId).toBeTruthy();
  });

  it("exposes life as a public label but NEVER leaks the session token", () => {
    const { state, players } = setupSeededGame(2);
    const bobView = viewFor(state, players[1].id);
    const alicePublic = bobView.players.find((p) => p.id === players[0].id);
    expect(alicePublic?.publicLabels.find((l) => l.name === "life")?.value).toBe(40);

    const serialized = JSON.stringify(bobView);
    expect(serialized).not.toContain("sess-0");
    expect(serialized).not.toContain("sess-1");
  });

  it("reveals a hand card to an opponent added to its audience (unified mechanism)", () => {
    const { state, players } = setupSeededGame(2);
    const [alice, bob] = players;
    const aliceHand = Object.values(state.objects).filter((o) => o.owner === alice.id && o.zone === "hand");
    // Reveal exactly one of Alice's hand cards to Bob by extending its audience.
    aliceHand[0].identityAudience = [alice.id, bob.id];

    const bobView = viewFor(state, bob.id);
    const revealed = bobView.objects.find((o) => o.id === aliceHand[0].id);
    expect(revealed?.identity?.scryfallId).toBeTruthy(); // Bob now sees that one card
    // The rest of Alice's hand stays hidden — count drops to 6.
    expect(bobView.hiddenCounts.find((h) => h.owner === alice.id && h.zone === "hand")?.count).toBe(6);
  });

  it("an unseated viewer (null) sees zero hidden identities", () => {
    const { state } = setupSeededGame(2);
    const spectator = viewFor(state, null);
    expect(spectator.you).toBeNull();
    for (const o of spectator.objects) {
      // Only public-zone objects appear, and identity is gated on audience membership (null ∉ any).
      if (o.zone === "command") continue; // commanders are public to everyone incl. null? audience is player ids
      expect(o.identity).toBeUndefined();
    }
    // No hand/library objects leak to a spectator.
    expect(spectator.objects.filter((o) => o.zone === "hand" || o.zone === "library")).toHaveLength(0);
  });
});
