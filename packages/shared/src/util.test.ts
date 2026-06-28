import { describe, expect, it } from "vitest";
import {
  isValidRoomCode,
  isValidUsername,
  normalizeRoomCode,
  normalizeUsername,
  randomRoomCode,
} from "./util";
import { ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH } from "./constants";

describe("isValidUsername", () => {
  it("accepts a normal name", () => {
    expect(isValidUsername("Marco")).toBe(true);
  });
  it("trims before validating", () => {
    expect(isValidUsername("  Marco  ")).toBe(true);
    expect(normalizeUsername("  Marco  ")).toBe("Marco");
  });
  it("rejects empty / whitespace-only (US-1)", () => {
    expect(isValidUsername("")).toBe(false);
    expect(isValidUsername("   ")).toBe(false);
  });
  it("rejects > 20 chars", () => {
    expect(isValidUsername("a".repeat(21))).toBe(false);
    expect(isValidUsername("a".repeat(20))).toBe(true);
  });
  it("rejects control characters", () => {
    expect(isValidUsername("badname")).toBe(false);
    expect(isValidUsername("tab\tname")).toBe(false);
  });
  it("rejects zero-width / format characters (would otherwise look empty)", () => {
    expect(isValidUsername("​")).toBe(false); // zero-width space
    expect(isValidUsername("ali‍ce")).toBe(false); // zero-width joiner inside
    expect(isValidUsername("﻿")).toBe(false); // BOM / zero-width no-break space
  });
});

describe("room codes", () => {
  it("generates valid codes from the unambiguous alphabet", () => {
    let i = 0;
    const seq = [0, 0.5, 0.99, 0.1, 0.3, 0.7];
    const code = randomRoomCode(() => seq[i++ % seq.length]);
    expect(code).toHaveLength(ROOM_CODE_LENGTH);
    expect(isValidRoomCode(code)).toBe(true);
    for (const ch of code) expect(ROOM_CODE_ALPHABET).toContain(ch);
  });
  it("normalizes to upper case", () => {
    expect(normalizeRoomCode("  abc23d ")).toBe("ABC23D");
  });
  it("rejects wrong length or ambiguous chars", () => {
    expect(isValidRoomCode("ABC2")).toBe(false);
    expect(isValidRoomCode("ABC2DO")).toBe(false); // O is not in the alphabet
  });
});
