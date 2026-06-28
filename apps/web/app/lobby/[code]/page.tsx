"use client";

import { useEffect, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { isValidUsername, normalizeRoomCode, type ResolvedDeck } from "@mtg/shared";
import {
  ensureSession,
  getUsername,
  rememberLobby,
  setUsername as persistUsername,
} from "../../../lib/session";
import { usePartyRoom } from "../../../lib/usePartyRoom";
import { SeatList } from "../../../components/SeatList";
import { DeckImport } from "../../../components/DeckImport";
import { RollReveal } from "../../../components/RollReveal";
import { TableStub } from "../../../components/TableStub";

export default function LobbyPage() {
  const params = useParams<{ code: string }>();
  const code = normalizeRoomCode((params?.code as string) ?? "");
  const searchParams = useSearchParams();
  const create = searchParams.get("create") === "1";

  const [session, setSession] = useState("");
  const [username, setLocalUsername] = useState("");
  const [nameDraft, setNameDraft] = useState("");
  const [joinUrl, setJoinUrl] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setSession(ensureSession());
    const u = getUsername() ?? "";
    setLocalUsername(u);
    setNameDraft(u);
    if (code) rememberLobby(code);
    if (typeof window !== "undefined") setJoinUrl(`${window.location.origin}/lobby/${code}`);
  }, [code]);

  const enabled = !!session && !!username;
  const { view, error, connected, send } = usePartyRoom(code, { session, username, create, enabled });

  // Name gate: deep-linked joiners who haven't set a name yet (US-3: join URL still needs a name).
  if (session && !username) {
    return (
      <div className="center-stage">
        <div className="card stack" style={{ width: "min(440px, 92vw)" }}>
          <h2>
            Joining lobby <span style={{ color: "var(--gold-bright)" }}>{code}</span>
          </h2>
          <div>
            <label htmlFor="name">Your name</label>
            <input
              id="name"
              type="text"
              value={nameDraft}
              maxLength={20}
              autoFocus
              onChange={(e) => setNameDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && isValidUsername(nameDraft)) {
                  persistUsername(nameDraft.trim());
                  setLocalUsername(nameDraft.trim());
                }
              }}
            />
          </div>
          <button
            className="btn btn-primary"
            disabled={!isValidUsername(nameDraft)}
            onClick={() => {
              persistUsername(nameDraft.trim());
              setLocalUsername(nameDraft.trim());
            }}
          >
            Continue
          </button>
        </div>
      </div>
    );
  }

  // Fatal join error: we never got a seat (lobby not found / full / started / name taken).
  if (error && (!view || view.you === null)) {
    return (
      <div className="center-stage">
        <div className="card stack" style={{ width: "min(440px, 92vw)", textAlign: "center" }}>
          <h2>Can’t join {code}</h2>
          <p className="error">{error.message}</p>
          <a className="btn btn-ghost" href="/">
            Back to home
          </a>
        </div>
      </div>
    );
  }

  if (!view) {
    return (
      <div className="center-stage">
        <p className="hint">{connected ? "Joining…" : "Connecting…"}</p>
      </div>
    );
  }

  const me = view.players.find((p) => p.id === view.you) ?? null;
  const isHost = view.hostId !== null && view.hostId === view.you;
  const connectedPlayers = view.players.filter((p) => p.connected);
  const readyPlayers = connectedPlayers.filter((p) => p.ready);
  const canStart = readyPlayers.length > 0 && readyPlayers.length === connectedPlayers.length;

  const useDeck = (deck: ResolvedDeck) => send({ t: "set_deck", deck });
  const toggleReady = () => send({ t: "set_ready", ready: !(me?.ready ?? false) });

  if (view.phase === "ROLLING" && view.roll) {
    return (
      <div className="center-stage">
        <div className="card" style={{ width: "min(680px, 94vw)" }}>
          <RollReveal roll={view.roll} players={view.players} you={view.you} />
        </div>
      </div>
    );
  }

  if (view.phase === "IN_GAME") {
    return (
      <div className="wrap">
        <h2>Table seated</h2>
        <p className="hint">
          The roll arranged the table. Gameplay actions arrive in iteration 2 — for now, play it out over
          your call.
        </p>
        <TableStub view={view} />
      </div>
    );
  }

  // OPEN
  return (
    <div className="wrap stack">
      <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-end" }}>
        <div>
          <div className="brand" style={{ fontSize: "1.8rem" }}>
            Lobby <span className="accent">{view.code}</span>
          </div>
          <p className="tagline">Starting life 40 · up to {view.seatCap} players</p>
        </div>
        <div className="row">
          <input type="text" readOnly value={joinUrl} style={{ width: 260 }} aria-label="Join link" />
          <button
            className="btn btn-ghost"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(joinUrl);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              } catch {
                /* clipboard may be blocked; the field is selectable */
              }
            }}
          >
            {copied ? "Copied" : "Copy link"}
          </button>
        </div>
      </div>

      {error && me && <p className="error">{error.message}</p>}

      <div className="row" style={{ alignItems: "flex-start", gap: 24 }}>
        <div className="card stack" style={{ flex: "1 1 320px" }}>
          <h3>Players</h3>
          <SeatList players={view.players} you={view.you} hostId={view.hostId} seatCap={view.seatCap} />

          <div className="divider" />

          <div className="row" style={{ justifyContent: "space-between" }}>
            <button
              className={`btn ${me?.ready ? "btn-ghost" : "btn-primary"}`}
              disabled={!me?.hasDeck}
              title={me?.hasDeck ? "" : "Load a deck with a commander first"}
              onClick={toggleReady}
            >
              {me?.ready ? "Unready" : "Ready up"}
            </button>

            {isHost && (
              <button
                className="btn btn-primary"
                disabled={!canStart}
                title={canStart ? "" : "Everyone must be ready"}
                onClick={() => send({ t: "start_game" })}
              >
                Start game
              </button>
            )}
          </div>
        </div>

        <div className="card stack" style={{ flex: "2 1 420px" }}>
          <h3>Your deck</h3>
          <DeckImport onUseDeck={useDeck} />
        </div>
      </div>
    </div>
  );
}
