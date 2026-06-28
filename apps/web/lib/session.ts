// Client-side ephemeral identity (US-1).
//
// A session uuid lives in sessionStorage and maps to exactly one seat server-side. It survives
// reloads within the same tab and socket reconnects, but is not durable across devices/tabs —
// exactly the "no account" model the spec calls for. We also remember the username typed on the
// landing page (so the lobby can auto-join) and the last lobby code (so US-1 can offer "Rejoin").

const SESSION_KEY = "mtg:session";
const USERNAME_KEY = "mtg:username";
const LOBBY_KEY = "mtg:last-lobby";

/** Returns sessionStorage when available, or null on the server / in environments without it. */
function store(): Storage | null {
  try {
    if (typeof sessionStorage === "undefined") return null;
    return sessionStorage;
  } catch {
    // Some browsers throw on storage access (private mode, blocked cookies).
    return null;
  }
}

/** Current session id, or null if one has not been minted yet (or no storage). */
export function getSession(): string | null {
  return store()?.getItem(SESSION_KEY) ?? null;
}

/**
 * Get-or-create the session id. Idempotent: the first call mints a uuid and persists it; later
 * calls (including after a reload) return the same value. Returns "" if storage is unavailable
 * (SSR) — callers run this inside an effect so storage is present.
 */
export function ensureSession(): string {
  const s = store();
  if (!s) return "";
  let id = s.getItem(SESSION_KEY);
  if (!id) {
    id = crypto.randomUUID();
    s.setItem(SESSION_KEY, id);
  }
  return id;
}

export function getUsername(): string | null {
  return store()?.getItem(USERNAME_KEY) ?? null;
}

export function setUsername(name: string): void {
  store()?.setItem(USERNAME_KEY, name);
}

/** Remember the lobby this session is in, so US-1 can offer to rejoin after a reload. */
export function rememberLobby(code: string): void {
  store()?.setItem(LOBBY_KEY, code);
}

export function recallLobby(): string | null {
  return store()?.getItem(LOBBY_KEY) ?? null;
}

export function forgetLobby(): void {
  store()?.removeItem(LOBBY_KEY);
}
