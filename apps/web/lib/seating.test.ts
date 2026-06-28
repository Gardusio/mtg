import { describe, expect, it } from "vitest";
import { egocentricRing, seatLayout, slotsForCount } from "./seating";

describe("egocentricRing", () => {
  it("rotates the ring so `you` is first, preserving clockwise order", () => {
    expect(egocentricRing(["a", "b", "c", "d"], "c")).toEqual(["c", "d", "a", "b"]);
  });
  it("is a no-op when you are already first", () => {
    expect(egocentricRing(["a", "b", "c"], "a")).toEqual(["a", "b", "c"]);
  });
  it("returns a copy when you are not in the ring or null", () => {
    expect(egocentricRing(["a", "b"], "z")).toEqual(["a", "b"]);
    expect(egocentricRing(["a", "b"], null)).toEqual(["a", "b"]);
  });
});

describe("seat layout", () => {
  it("places you at the bottom", () => {
    const layout = seatLayout(["a", "b", "c", "d"], "b");
    expect(layout[0]).toEqual({ id: "b", slot: "bottom" });
  });
  it("uses count-specific slots", () => {
    expect(slotsForCount(2)).toEqual(["bottom", "top"]);
    expect(slotsForCount(4)).toEqual(["bottom", "left", "top", "right"]);
  });
});
