import { describe, expect, it } from "vitest";
import { parseDecklist } from "./parse";

describe("parseDecklist — commander convention (US-4)", () => {
  it("parses the positional convention: body, blank line, single commander", () => {
    const p = parseDecklist(`1 Sol Ring\n10 Forest\n\nAtraxa, Praetors' Voice`);
    expect(p.error).toBeUndefined();
    expect(p.body).toHaveLength(2);
    expect(p.body[1]).toMatchObject({ qty: 10, name: "Forest" });
    expect(p.commanders).toEqual(["Atraxa, Praetors' Voice"]);
  });

  it("supports partners (two commander lines)", () => {
    const p = parseDecklist(`1 Sol Ring\n\nThrasios, Triton Hero\nTymna the Weaver`);
    expect(p.error).toBeUndefined();
    expect(p.commanders).toEqual(["Thrasios, Triton Hero", "Tymna the Weaver"]);
  });

  it('accepts a "Commander" header line as the delimiter (option b)', () => {
    const p = parseDecklist(`3 Mountain\n1 Sol Ring\nCommander:\nKrenko, Mob Boss`);
    expect(p.error).toBeUndefined();
    expect(p.body).toHaveLength(2);
    expect(p.commanders).toEqual(["Krenko, Mob Boss"]);
  });

  it("ignores LEADING blank lines (left-trim) — a common paste artifact", () => {
    const p = parseDecklist(`\n\n1 Forest\n1 Island\n\nAtraxa, Praetors' Voice`);
    expect(p.error).toBeUndefined();
    expect(p.body).toHaveLength(2);
    expect(p.commanders).toEqual(["Atraxa, Praetors' Voice"]);
  });

  it("ignores trailing blank lines (right-trim)", () => {
    const p = parseDecklist(`1 Sol Ring\n\nKrenko, Mob Boss\n\n\n`);
    expect(p.error).toBeUndefined();
    expect(p.commanders).toEqual(["Krenko, Mob Boss"]);
  });

  it("forces commander quantity to 1 and ignores a set-code suffix", () => {
    const p = parseDecklist(`1 Forest\n\n1 Krenko, Mob Boss (CMM) 297`);
    expect(p.commanders).toEqual(["Krenko, Mob Boss"]);
  });

  it("errors when no separator/commander is present", () => {
    const p = parseDecklist(`1 Sol Ring\n10 Forest`);
    expect(p.error).toBeTruthy();
    expect(p.commanders).toHaveLength(0);
  });

  it("errors on more than 2 commander lines", () => {
    const p = parseDecklist(`1 Forest\n\nA\nB\nC`);
    expect(p.error).toBeTruthy();
    expect(p.commanders).toHaveLength(0);
  });

  it("errors on an empty paste", () => {
    expect(parseDecklist("   \n  ").error).toBeTruthy();
  });

  it("parses quantities written as '3x Name'", () => {
    const p = parseDecklist(`3x Mountain\n\nKrenko, Mob Boss`);
    expect(p.body[0]).toMatchObject({ qty: 3, name: "Mountain" });
  });
});
