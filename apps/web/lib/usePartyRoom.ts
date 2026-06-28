"use client";

// React hook wrapping the PartySocket connection to a GameRoom. Connects with the session in the
// query string, sends a join intent on open (PartySocket auto-reconnects → re-join → seat reclaim),
// and exposes the latest redacted View plus a typed `send` for intents.

import { useCallback, useEffect, useRef, useState } from "react";
import PartySocket from "partysocket";
import { PARTY_NAME, type Intent, type ServerMsg, type View } from "@mtg/shared";

const PARTY_HOST = process.env.NEXT_PUBLIC_PARTY_HOST ?? "localhost:8787";

export interface RoomError {
  code: string;
  message: string;
}

export interface UsePartyRoom {
  view: View | null;
  error: RoomError | null;
  connected: boolean;
  send: (intent: Intent) => void;
}

export interface UsePartyRoomOptions {
  session: string;
  username: string;
  create: boolean;
  /** Gate the connection until we have a session + username. */
  enabled: boolean;
}

export function usePartyRoom(code: string, opts: UsePartyRoomOptions): UsePartyRoom {
  const { session, username, create, enabled } = opts;
  const [view, setView] = useState<View | null>(null);
  const [error, setError] = useState<RoomError | null>(null);
  const [connected, setConnected] = useState(false);
  const socketRef = useRef<PartySocket | null>(null);

  useEffect(() => {
    if (!enabled || !session || !code) return;

    const socket = new PartySocket({
      host: PARTY_HOST,
      party: PARTY_NAME,
      room: code,
      query: { session },
    });
    socketRef.current = socket;

    const onOpen = () => {
      setConnected(true);
      const join: Intent = { t: "join", session, username, create };
      socket.send(JSON.stringify(join));
    };
    const onMessage = (event: MessageEvent) => {
      let msg: ServerMsg;
      try {
        msg = JSON.parse(event.data as string) as ServerMsg;
      } catch {
        return;
      }
      if (msg.type === "view") {
        setView(msg.view);
        setError(null);
      } else if (msg.type === "error") {
        setError({ code: msg.code, message: msg.message });
      }
    };
    const onClose = () => setConnected(false);

    socket.addEventListener("open", onOpen);
    socket.addEventListener("message", onMessage);
    socket.addEventListener("close", onClose);

    return () => {
      socket.removeEventListener("open", onOpen);
      socket.removeEventListener("message", onMessage);
      socket.removeEventListener("close", onClose);
      socket.close();
      socketRef.current = null;
    };
  }, [code, session, username, create, enabled]);

  const send = useCallback((intent: Intent) => {
    socketRef.current?.send(JSON.stringify(intent));
  }, []);

  return { view, error, connected, send };
}
