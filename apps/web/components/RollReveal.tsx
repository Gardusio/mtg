"use client";

import { useEffect, useState } from "react";
import { ROLL_DIE_SIDES, type PlayerId, type PlayerPublic, type RollView } from "@mtg/shared";

// Synced, non-interactive reveal (US-6): every client animates from the SAME server result and
// settles at roll.revealAt. No "click to roll" — the server already decided the outcome.
export function RollReveal({
  roll,
  players,
  you,
}: {
  roll: RollView;
  players: PlayerPublic[];
  you: PlayerId | null;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 90);
    return () => clearInterval(id);
  }, []);

  const total = 2400; // visual ramp; the server seeds at roll.revealAt regardless
  const remaining = Math.max(0, roll.revealAt - now);
  const settled = remaining <= 0;
  const nameOf = (id: PlayerId) => players.find((p) => p.id === id)?.username ?? "…";
  const elapsedPct = Math.min(100, Math.max(0, (1 - remaining / total) * 100));

  return (
    <div className="stack" style={{ textAlign: "center" }}>
      <h2>Rolling for turn order</h2>
      <p className="hint">Highest roll starts; the table seats clockwise from there.</p>

      <div className="dice">
        {roll.results.map(({ player, die }) => {
          const isWinner = settled && roll.order[0] === player;
          return (
            <div key={player} className={`die${settled ? "" : " rolling"}${isWinner ? " winner" : ""}`}>
              <div className="face">{settled ? die : 1 + ((now + die) % ROLL_DIE_SIDES)}</div>
              <div className="hint">
                {nameOf(player)}
                {player === you ? " (you)" : ""}
              </div>
            </div>
          );
        })}
      </div>

      {settled ? (
        <p>
          <strong style={{ color: "var(--gold-bright)" }}>{nameOf(roll.order[0])}</strong> goes first. Seating the
          table…
        </p>
      ) : (
        <div className="progress">
          <span style={{ width: `${elapsedPct}%` }} />
        </div>
      )}
    </div>
  );
}
