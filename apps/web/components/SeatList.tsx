import type { PlayerPublic, PlayerId } from "@mtg/shared";

export function SeatList({
  players,
  you,
  hostId,
  seatCap,
}: {
  players: PlayerPublic[];
  you: PlayerId | null;
  hostId: PlayerId | null;
  seatCap: number;
}) {
  const empties = Math.max(0, seatCap - players.length);
  return (
    <div className="seats">
      {players.map((p) => (
        <div key={p.id} className={`seat${p.id === you ? " you" : ""}`}>
          <div className="who">
            <span className="name">
              {p.username}
              {p.id === you ? " (you)" : ""}
            </span>
            <span className="hint">{p.hasDeck ? "Deck loaded" : "No deck yet"}</span>
          </div>
          <div className="row">
            {p.id === hostId && <span className="pill host">Host</span>}
            {!p.connected && <span className="pill off">Disconnected</span>}
            <span className={`pill${p.ready ? " ready" : ""}`}>{p.ready ? "Ready" : "Not ready"}</span>
          </div>
        </div>
      ))}
      {Array.from({ length: empties }, (_, i) => (
        <div key={`empty-${i}`} className="seat" style={{ opacity: 0.45 }}>
          <div className="who">
            <span className="name">Open seat</span>
            <span className="hint">Waiting for a player…</span>
          </div>
        </div>
      ))}
    </div>
  );
}
