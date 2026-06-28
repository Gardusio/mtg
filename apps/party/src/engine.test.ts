import { describe, expect, it } from "vitest";
import { ErrorCode, RECONNECT_GRACE_MS } from "@mtg/shared";
import { applyIntent, freshRoom, handleJoin, rescheduleGrace } from "./engine";
import { makeTestRng } from "./rng";
import { fakeDeck } from "./test-helpers";

const NOW = 1000;
const rng = () => makeTestRng(1);

describe("handleJoin — create / join / reclaim (US-1, US-2, US-3)", () => {
  it("create=true on an uncreated room seats the host at seat 0 and sets hostId", () => {
    const state = freshRoom("ABC234");
    const res = handleJoin(state, "s1", "Alice", true, NOW);
    expect(res.player?.role).toBe("host");
    expect(res.player?.seat).toBe(0);
    expect(state.hostId).toBe(res.player?.id);
  });

  it("join without create on an uncreated room → ROOM_NOT_FOUND", () => {
    const state = freshRoom("ABC234");
    expect(handleJoin(state, "s1", "Alice", false, NOW).error).toBe(ErrorCode.ROOM_NOT_FOUND);
  });

  it("rejects an invalid username", () => {
    const state = freshRoom("ABC234");
    expect(handleJoin(state, "s1", "   ", true, NOW).error).toBe(ErrorCode.USERNAME_INVALID);
  });

  it("fills to capacity then rejects with ROOM_FULL", () => {
    const state = freshRoom("ABC234");
    handleJoin(state, "s0", "Host", true, NOW);
    handleJoin(state, "s1", "G1", false, NOW);
    handleJoin(state, "s2", "G2", false, NOW);
    handleJoin(state, "s3", "G3", false, NOW);
    expect(handleJoin(state, "s4", "G4", false, NOW).error).toBe(ErrorCode.ROOM_FULL);
  });

  it("rejects a duplicate username (case-insensitive)", () => {
    const state = freshRoom("ABC234");
    handleJoin(state, "s0", "Alice", true, NOW);
    expect(handleJoin(state, "s1", "alice", false, NOW).error).toBe(ErrorCode.USERNAME_TAKEN);
  });

  it("reclaims the SAME seat for a returning session (deck/role/seat preserved, username ignored)", () => {
    const state = freshRoom("ABC234");
    const first = handleJoin(state, "s0", "Alice", true, NOW).player!;
    applyIntent(state, first.id, { t: "set_deck", deck: fakeDeck(10, ["c0"]) }, rng(), NOW);

    const again = handleJoin(state, "s0", "DifferentName", false, NOW + 100);
    expect(again.player?.id).toBe(first.id);
    expect(again.player?.seat).toBe(0);
    expect(again.player?.role).toBe("host");
    expect(again.player?.username).toBe("Alice"); // username is not changed on reclaim
    expect(again.player?.deck).toBeDefined();
    expect(Object.keys(state.players)).toHaveLength(1); // not a new seat
  });

  it("rejects a brand-new join once the game has started → GAME_STARTED", () => {
    const state = freshRoom("ABC234");
    const host = handleJoin(state, "s0", "Host", true, NOW).player!;
    applyIntent(state, host.id, { t: "set_deck", deck: fakeDeck(10, ["c0"]) }, rng(), NOW);
    applyIntent(state, host.id, { t: "set_ready", ready: true }, rng(), NOW);
    applyIntent(state, host.id, { t: "start_game" }, rng(), NOW);
    expect(handleJoin(state, "s9", "Latecomer", false, NOW).error).toBe(ErrorCode.GAME_STARTED);
  });
});

describe("set_deck / set_ready (US-4, US-5)", () => {
  it("blocks ready without a commander deck (NO_DECK)", () => {
    const state = freshRoom("ABC234");
    const host = handleJoin(state, "s0", "Host", true, NOW).player!;
    expect(applyIntent(state, host.id, { t: "set_ready", ready: true }, rng(), NOW).error).toBe(
      ErrorCode.NO_DECK,
    );
  });

  it("clears ready when the deck is replaced", () => {
    const state = freshRoom("ABC234");
    const host = handleJoin(state, "s0", "Host", true, NOW).player!;
    applyIntent(state, host.id, { t: "set_deck", deck: fakeDeck(10, ["c0"]) }, rng(), NOW);
    applyIntent(state, host.id, { t: "set_ready", ready: true }, rng(), NOW);
    expect(state.players[host.id].ready).toBe(true);
    applyIntent(state, host.id, { t: "set_deck", deck: fakeDeck(12, ["c1"]) }, rng(), NOW);
    expect(state.players[host.id].ready).toBe(false);
  });
});

describe("start_game (US-5 → US-6)", () => {
  function readyTwo() {
    const state = freshRoom("ABC234");
    const host = handleJoin(state, "s0", "Host", true, NOW).player!;
    const guest = handleJoin(state, "s1", "Guest", false, NOW).player!;
    applyIntent(state, host.id, { t: "set_deck", deck: fakeDeck(10, ["c0"]) }, rng(), NOW);
    applyIntent(state, guest.id, { t: "set_deck", deck: fakeDeck(10, ["c1"]) }, rng(), NOW);
    return { state, host, guest };
  }

  it("only the host may start (NOT_HOST for a guest)", () => {
    const { state, host, guest } = readyTwo();
    applyIntent(state, host.id, { t: "set_ready", ready: true }, rng(), NOW);
    applyIntent(state, guest.id, { t: "set_ready", ready: true }, rng(), NOW);
    expect(applyIntent(state, guest.id, { t: "start_game" }, rng(), NOW).error).toBe(ErrorCode.NOT_HOST);
  });

  it("rejects start when a connected player is not ready (NOT_ALL_READY)", () => {
    const { state, host } = readyTwo();
    applyIntent(state, host.id, { t: "set_ready", ready: true }, rng(), NOW);
    // guest never readies
    expect(applyIntent(state, host.id, { t: "start_game" }, rng(), NOW).error).toBe(
      ErrorCode.NOT_ALL_READY,
    );
  });

  it("allows a solo ready player to start", () => {
    const state = freshRoom("ABC234");
    const host = handleJoin(state, "s0", "Host", true, NOW).player!;
    applyIntent(state, host.id, { t: "set_deck", deck: fakeDeck(10, ["c0"]) }, rng(), NOW);
    applyIntent(state, host.id, { t: "set_ready", ready: true }, rng(), NOW);
    const res = applyIntent(state, host.id, { t: "start_game" }, rng(), NOW);
    expect(res.ok).toBe(true);
    expect(state.phase).toBe("ROLLING");
  });

  it("rejects start when nobody is ready (NO_PLAYERS_READY)", () => {
    const { state, host } = readyTwo();
    expect(applyIntent(state, host.id, { t: "start_game" }, rng(), NOW).error).toBe(
      ErrorCode.NO_PLAYERS_READY,
    );
  });
});

describe("rescheduleGrace", () => {
  it("collapses churn to exactly one grace task at the earliest deadline", () => {
    const state = freshRoom("ABC234");
    const a = handleJoin(state, "s0", "A", true, NOW).player!;
    const b = handleJoin(state, "s1", "B", false, NOW).player!;
    state.players[a.id].connected = false;
    state.players[a.id].disconnectedAt = 5000;
    state.players[b.id].connected = false;
    state.players[b.id].disconnectedAt = 3000;
    // simulate accumulated stale grace tasks from repeated disconnects
    state.alarms.push({ kind: "grace", dueAt: 999999 }, { kind: "grace", dueAt: 888888 });

    rescheduleGrace(state);
    const grace = state.alarms.filter((x) => x.kind === "grace");
    expect(grace).toHaveLength(1);
    expect(grace[0].dueAt).toBe(3000 + RECONNECT_GRACE_MS); // earliest deadline
  });

  it("removes the grace task once everyone is connected again", () => {
    const state = freshRoom("ABC234");
    handleJoin(state, "s0", "A", true, NOW);
    state.alarms.push({ kind: "grace", dueAt: 123 });
    rescheduleGrace(state);
    expect(state.alarms.filter((x) => x.kind === "grace")).toHaveLength(0);
  });
});
