// Deterministic, pure name normalization. The SAME function runs on both sides of the match:
// at ingest time on each Scryfall `name` (stored as `name_normalized`) and at import time on each
// pasted line. Exact-match on the normalized form is the whole resolution strategy (US-4).

/**
 * A trailing set-code suffix like "(C21)" optionally followed by a collector number ("263", "12a",
 * "MIR-99", "★"). Set codes are 1–6 alphanumerics in parens; the optional trailing token is the
 * collector number. Card names that contain parenthesised words (e.g. "B.F.M. (Big Furry Monster)")
 * are NOT matched because their inner text has spaces / exceeds 6 chars.
 */
const SET_CODE_SUFFIX = /\s*\([0-9A-Za-z]{1,6}\)(?:\s+[0-9A-Za-z★*-]+)?\s*$/;

// Unicode combining marks (U+0300–U+036F) left behind after NFD decomposition — the diacritic
// codepoints. Built from an escaped string so the source file contains no literal combining bytes.
const COMBINING_MARKS = new RegExp("[\\u0300-\\u036F]", "g");

/**
 * Strip a trailing set-code suffix (and its collector number) from a card name. Used by both
 * `normalizeCardName` and the parser so the displayed `name` is the bare card name.
 */
export function stripSetCode(name: string): string {
  return name.replace(SET_CODE_SUFFIX, "");
}

/**
 * Normalize a raw card name for exact matching:
 * - strip a trailing set-code suffix (e.g. "(C21) 263")
 * - decompose (NFD) and remove diacritic combining marks ("Lim-Dûl" -> "Lim-Dul")
 * - lower-case
 * - collapse internal whitespace to single spaces
 * - trim
 */
export function normalizeCardName(raw: string): string {
  return stripSetCode(raw)
    .normalize("NFD")
    .replace(COMBINING_MARKS, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Normalized FRONT-FACE name of a card. Scryfall stores multi-face cards (transform/MDFC/split/
 * adventure/flip) under their full "Front // Back" name, but decklists reference only the front face.
 * This is the match key for those references; for single-faced cards it equals normalizeCardName.
 */
export function frontFaceNormalized(name: string): string {
  return normalizeCardName(name.split(/\s*\/\/\s*/)[0] ?? name);
}
