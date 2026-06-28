"use client";

// The seeded table after the roll (iteration-1 finish line). Egocentric: you at the bottom, others
// clockwise. No gameplay interactions yet — just the arrangement, life, zone counts, commanders.

import type { View, PlayerId } from "@mtg/shared";
import { seatLayout } from "../lib/seating";
import { cardImageUrl } from "../lib/scryfall";

export function TableStub({ view }: { view: View }) {
  const layout = seatLayout(view.seatingRing, view.you);

  return (
    <div className="table">
      <div className="table-center">Battlefield</div>
      {layout.map(({ id, slot }) => {
        const player = view.players.find((p) => p.id === id);
        if (!player) return null;
        const life = player.publicLabels.find((l) => l.name === "life")?.value ?? 0;
        const hand = view.hiddenCounts.find((h) => h.owner === id && h.zone === "hand")?.count ?? 0;
        const library = view.hiddenCounts.find((h) => h.owner === id && h.zone === "library")?.count ?? 0;
        const ownHand = view.objects.filter((o) => o.owner === id && o.zone === "hand").length;
        const commanders = view.objects.filter((o) => o.owner === id && o.zone === "command");

        return (
          <div key={id} className={`tableseat slot-${slot}${id === view.you ? " you" : ""}`}>
            <div className="topline">
              <strong>
                {player.username}
                {id === view.you ? " (you)" : ""}
                {id === view.activePlayer ? " ●" : ""}
              </strong>
              <span className="life">{life}</span>
            </div>
            <div className="counts">
              Hand {hand + ownHand} · Library {library}
            </div>
            <div className="commanders">
              {commanders.map((c) =>
                c.identity?.scryfallId ? (
                  <div
                    key={c.id}
                    className="commander"
                    style={{ backgroundImage: `url(${cardImageUrl(c.identity.scryfallId, "small")})` }}
                    title="Commander"
                  />
                ) : (
                  <div key={c.id} className="commander">
                    cmdr
                  </div>
                ),
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
