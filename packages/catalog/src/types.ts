// Public types for @mtg/catalog. apps/web depends on this EXACT shape (see architecture.md §11).
// The catalog turns pasted decklists into a `ResolvedDeck` (the wire shape) plus rich
// per-line feedback (US-4 "Resolution & feedback"). It never enforces legality.

import type { ResolvedDeck } from "@mtg/shared";

/** A resolved card identity: the Scryfall id we store on the seat + the catalog display name. */
export interface CardRef {
  scryfallId: string;
  name: string;
}

/**
 * Resolve a set of already-normalized names in ONE batch (a single Supabase query).
 * Returns a map from normalizedName -> CardRef for the names that resolved; names that did not
 * resolve are simply absent from the map (never throw on a miss — misses are user feedback).
 */
export type BatchLookup = (normalizedNames: string[]) => Promise<Map<string, CardRef>>;

/** The pure, lookup-free parse of a pasted decklist (US-4 "Parsing contract"). */
export interface ParsedDecklist {
  /** Contiguous body, one card per line; qty>=1, name is the set-code-stripped card name. */
  body: { qty: number; name: string; raw: string }[];
  /** 1..2 commander name lines (quantity forced to 1 and ignored). */
  commanders: string[];
  /** Set iff the structure is invalid (no separator, >2 commander lines, empty). */
  error?: string;
}

/** The full result of resolving a decklist against the local card DB (US-4). */
export interface ResolveResult {
  /** true iff a commander was declared AND all commander lines resolved AND >=1 body card resolved. */
  ok: boolean;
  /** Present iff `ok`. The wire shape stored on the seat via `set_deck`. */
  deck?: ResolvedDeck;
  /** Sum of body quantities (resolved + unresolved). */
  totalCards: number;
  /** Sum of RESOLVED body quantities. */
  resolvedCount: number;
  /** Body lines whose name did NOT resolve (flagged, never silently dropped). */
  unresolved: string[];
  /** Commander name lines that did not resolve. */
  commanderUnresolved: string[];
  /** Human-readable reasons readiness is blocked (US-4 "Blocks readiness"). */
  blockers: string[];
}
