"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { isValidUsername, isValidRoomCode, normalizeRoomCode, randomRoomCode } from "@mtg/shared";
import { ensureSession, getSession, getUsername, recallLobby, setUsername } from "../lib/session";

export default function Landing() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [rejoin, setRejoin] = useState<string | null>(null);

  useEffect(() => {
    setName(getUsername() ?? "");
    const last = recallLobby();
    if (last && getSession()) setRejoin(last);
  }, []);

  function commitName(): boolean {
    if (!isValidUsername(name)) {
      setError("Enter a name (1–20 characters).");
      return false;
    }
    setError(null);
    ensureSession();
    setUsername(name.trim());
    return true;
  }

  function createLobby() {
    if (!commitName()) return;
    router.push(`/lobby/${randomRoomCode()}?create=1`);
  }

  function joinLobby() {
    if (!commitName()) return;
    const c = normalizeRoomCode(code);
    if (!isValidRoomCode(c)) {
      setError("That lobby code doesn't look right.");
      return;
    }
    router.push(`/lobby/${c}`);
  }

  return (
    <div className="center-stage">
      <div className="card stack" style={{ width: "min(460px, 92vw)" }}>
        <div>
          <div className="brand">
            MTG <span className="accent">Tabletop</span>
          </div>
          <p className="tagline">A table, not a game. Bring your own rules.</p>
        </div>

        <div>
          <label htmlFor="name">Your name</label>
          <input
            id="name"
            type="text"
            value={name}
            maxLength={20}
            placeholder="e.g. Marco"
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && createLobby()}
          />
        </div>

        {error && <p className="error">{error}</p>}

        <div className="row">
          <button className="btn btn-primary" onClick={createLobby}>
            Create a lobby
          </button>
        </div>

        <div className="divider" />

        <div>
          <label htmlFor="code">Join with a code</label>
          <div className="row">
            <input
              id="code"
              type="text"
              value={code}
              placeholder="6-character code"
              style={{ textTransform: "uppercase", flex: 1 }}
              onChange={(e) => setCode(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && joinLobby()}
            />
            <button className="btn btn-ghost" onClick={joinLobby}>
              Join
            </button>
          </div>
        </div>

        {rejoin && (
          <p className="hint">
            You have an active seat in{" "}
            <a href={`/lobby/${rejoin}`}>
              <strong>{rejoin}</strong>
            </a>{" "}
            — rejoin it.
          </p>
        )}
      </div>
    </div>
  );
}
