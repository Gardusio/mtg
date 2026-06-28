"use client";

import { useState } from "react";
import type { ResolvedDeck } from "@mtg/shared";
import type { ResolveResult } from "@mtg/catalog";

const PLACEHOLDER = `1 Sol Ring
1 Arcane Signet
30 Forest
...

Atraxa, Praetors' Voice`;

export function DeckImport({ onUseDeck }: { onUseDeck: (deck: ResolvedDeck) => void }) {
  const [text, setText] = useState("");
  const [result, setResult] = useState<ResolveResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function resolve() {
    setLoading(true);
    setErr(null);
    setResult(null);
    try {
      const res = await fetch("/api/resolve-deck", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error ?? `Resolve failed (${res.status})`);
      }
      setResult((await res.json()) as ResolveResult);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not resolve the decklist.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="stack">
      <div>
        <label htmlFor="decklist">Decklist</label>
        <textarea
          id="decklist"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={PLACEHOLDER}
          spellCheck={false}
        />
        <p className="hint">
          Body, then <strong>one blank line</strong>, then your commander (or a “Commander” line).
          Partners: two commander lines. No legality is checked.
        </p>
      </div>

      <div className="row">
        <button className="btn btn-ghost" onClick={resolve} disabled={loading || text.trim() === ""}>
          {loading ? "Resolving…" : "Resolve deck"}
        </button>
        {result?.ok && result.deck && (
          <button className="btn btn-primary" onClick={() => onUseDeck(result.deck!)}>
            Use this deck
          </button>
        )}
      </div>

      {err && <p className="error">{err}</p>}

      {result && (
        <div className="card" style={{ padding: 16 }}>
          <div className="row" style={{ justifyContent: "space-between" }}>
            <strong>
              {result.resolvedCount}/{result.totalCards} cards resolved
            </strong>
            <span className={result.ok ? "pill ready" : "pill off"}>{result.ok ? "Ready to use" : "Not usable"}</span>
          </div>

          {result.blockers.length > 0 && (
            <ul className="error" style={{ margin: "10px 0 0", paddingLeft: 18 }}>
              {result.blockers.map((b, i) => (
                <li key={i}>{b}</li>
              ))}
            </ul>
          )}

          {(result.unresolved.length > 0 || result.commanderUnresolved.length > 0) && (
            <div style={{ marginTop: 10 }}>
              <p className="hint" style={{ marginBottom: 4 }}>
                Unresolved (fix the spelling — these are flagged, never silently dropped):
              </p>
              <ul className="hint" style={{ margin: 0, paddingLeft: 18 }}>
                {result.commanderUnresolved.map((c, i) => (
                  <li key={`c-${i}`}>commander: {c}</li>
                ))}
                {result.unresolved.map((u, i) => (
                  <li key={`u-${i}`}>{u}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
