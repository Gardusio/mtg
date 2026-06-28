// @mtg/catalog — Scryfall card catalog + the pure decklist resolver (US-4).
// apps/web's /api/resolve-deck route imports resolveDecklist + createSupabaseLookup.

export { normalizeCardName, stripSetCode } from "./normalize";
export { parseDecklist } from "./parse";
export { resolveDecklist } from "./resolve";
export { createSupabaseLookup } from "./supabase";
export type { BatchLookup, CardRef, ParsedDecklist, ResolveResult } from "./types";
