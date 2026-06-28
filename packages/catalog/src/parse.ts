// Pure decklist parsing — the commander positional convention (US-4 "Parsing contract").
// No lookups here; resolve.ts turns names into scryfall ids. Parsing is LITERAL: it never
// dedupes across the body/commander boundary and never validates legality.

import { COMMANDER_MAX } from "@mtg/shared";
import { stripSetCode } from "./normalize";
import type { ParsedDecklist } from "./types";

// A standalone "Commander" / "Commander:" marker line, used as the delimiter when present (option b).
const COMMANDER_HEADER = /^commander:?$/i;

/** Strip trailing foil markers, category tags, and the set-code/collector suffix from a name. */
function cleanName(s: string): string {
  let n = s.trim();
  n = n.replace(/\s*\*[^*]*\*\s*$/g, ""); // *F*, *E* foil markers
  n = n.replace(/\s*\[[^\]]*\]\s*$/g, ""); // [Lands] category tags
  n = stripSetCode(n); // (C21) 263 set-code + collector number
  return n.trim();
}

/** Parse a single "<qty> <name>" line (qty optional, "x" optional). Quantity defaults to 1. */
function parseCardLine(line: string): { qty: number; name: string; raw: string } {
  const raw = line.trim();
  const m = raw.match(/^(\d+)\s*[xX]?\s+(.+)$/);
  let qty = 1;
  let namePart = raw;
  if (m) {
    qty = parseInt(m[1], 10);
    namePart = m[2];
  }
  return { qty: qty > 0 ? qty : 1, name: cleanName(namePart), raw };
}

function parseBody(lines: string[]): ParsedDecklist["body"] {
  return lines.filter((l) => l.trim() !== "").map(parseCardLine);
}

/**
 * Parse a pasted decklist into a contiguous body + a 1–2 line commander block.
 * Convention: body, then a SINGLE blank line (or a "Commander" marker line), then the commander(s).
 * The paste is right-trimmed first so trailing blank lines don't matter.
 */
export function parseDecklist(text: string): ParsedDecklist {
  const trimmed = text.replace(/\s+$/g, ""); // right-trim drops trailing whitespace/blank lines
  if (trimmed.trim() === "") {
    return { body: [], commanders: [], error: "Empty decklist — paste your decklist." };
  }

  // Drop LEADING blank lines too (a common paste artifact). Without this, a leading blank would be
  // chosen as the body/commander separator and the whole list would be read as the commander block.
  const allLines = trimmed.split(/\r?\n/);
  let firstContent = 0;
  while (firstContent < allLines.length && allLines[firstContent].trim() === "") firstContent++;
  const lines = allLines.slice(firstContent);

  // The header marker takes precedence; otherwise the first blank line is the delimiter.
  const headerIdx = lines.findIndex((l) => COMMANDER_HEADER.test(l.trim()));
  let bodyLines: string[];
  let commanderLines: string[];

  if (headerIdx >= 0) {
    bodyLines = lines.slice(0, headerIdx);
    commanderLines = lines.slice(headerIdx + 1).filter((l) => l.trim() !== "");
  } else {
    const blankIdx = lines.findIndex((l) => l.trim() === "");
    if (blankIdx < 0) {
      return {
        body: parseBody(lines),
        commanders: [],
        error: 'No commander declared — add a blank line then your commander, or a "Commander" line.',
      };
    }
    bodyLines = lines.slice(0, blankIdx);
    commanderLines = lines.slice(blankIdx + 1).filter((l) => l.trim() !== "");
  }

  const body = parseBody(bodyLines);

  if (commanderLines.length === 0) {
    return { body, commanders: [], error: "No commander found after the separator." };
  }
  if (commanderLines.length > COMMANDER_MAX) {
    return {
      body,
      commanders: [],
      error: `Too many commander lines (${commanderLines.length}); 1 or 2 are allowed.`,
    };
  }

  // Commander quantity is forced to 1 and ignored.
  const commanders = commanderLines.map((l) => parseCardLine(l).name);
  return { body, commanders };
}
