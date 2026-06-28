import { describe, expect, it } from "vitest";
import { frontFaceNormalized, normalizeCardName, stripSetCode } from "./normalize";

describe("normalizeCardName", () => {
  it("lower-cases and collapses whitespace", () => {
    expect(normalizeCardName("  Sol   Ring ")).toBe("sol ring");
  });
  it("strips diacritics", () => {
    expect(normalizeCardName("Lim-Dûl the Necromancer")).toBe("lim-dul the necromancer");
    expect(normalizeCardName("Juzám Djinn")).toBe("juzam djinn");
  });
  it("strips a trailing set-code suffix and collector number", () => {
    expect(normalizeCardName("Sol Ring (C21) 263")).toBe("sol ring");
    expect(normalizeCardName("Lightning Bolt (LEB)")).toBe("lightning bolt");
  });
  it("keeps apostrophes and commas that are part of the name", () => {
    expect(normalizeCardName("Atraxa, Praetors' Voice")).toBe("atraxa, praetors' voice");
  });
});

describe("frontFaceNormalized", () => {
  it("takes the front face of a double-faced name", () => {
    expect(frontFaceNormalized("Sephiroth, Fabled SOLDIER // Sephiroth, One-Winged Angel")).toBe(
      "sephiroth, fabled soldier",
    );
    expect(frontFaceNormalized("Fire // Ice")).toBe("fire");
  });
  it("equals normalizeCardName for single-faced names", () => {
    expect(frontFaceNormalized("Sol Ring")).toBe("sol ring");
    // and matches what split_part(name_normalized, ' // ', 1) yields in the SQL backfill
    expect(frontFaceNormalized("Fire // Ice")).toBe(normalizeCardName("Fire // Ice").split(" // ")[0]);
  });
});

describe("stripSetCode", () => {
  it("removes only a trailing parenthesised set code", () => {
    expect(stripSetCode("Sol Ring (C21)")).toBe("Sol Ring");
    expect(stripSetCode("Sol Ring (C21) 263")).toBe("Sol Ring");
  });
});
