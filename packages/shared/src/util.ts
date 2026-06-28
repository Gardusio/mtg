// Pure helpers shared by client and server: username validation and room-code generation.

import {
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  USERNAME_MAX_LENGTH,
  USERNAME_MIN_LENGTH,
} from "./constants";

// Non-printable code points: control (\p{Cc} = C0/C1), format / zero-width (\p{Cf}, e.g. U+200B–200D,
// U+FEFF), and line/paragraph separators (\p{Zl}/\p{Zp}). trim() strips ordinary whitespace but NOT
// zero-width format chars, so a name of only U+200B would otherwise pass as "1 printable character".
const NON_PRINTABLE = new RegExp("[\\p{Cc}\\p{Cf}\\p{Zl}\\p{Zp}]", "u");

export function normalizeUsername(raw: string): string {
  return raw.trim();
}

/** US-1: a non-empty username of 1–20 printable characters (trimmed; no control/zero-width chars). */
export function isValidUsername(raw: string): boolean {
  const name = normalizeUsername(raw);
  if (name.length < USERNAME_MIN_LENGTH || name.length > USERNAME_MAX_LENGTH) return false;
  return !NON_PRINTABLE.test(name);
}

export function normalizeRoomCode(raw: string): string {
  return raw.trim().toUpperCase();
}

export function isValidRoomCode(code: string): boolean {
  if (code.length !== ROOM_CODE_LENGTH) return false;
  for (const ch of code) {
    if (!ROOM_CODE_ALPHABET.includes(ch)) return false;
  }
  return true;
}

/**
 * Generate a room code from the unambiguous alphabet. The code is not secret, so a non-crypto
 * `rand` is acceptable; the server rejects collisions (ROOM_CODE_TAKEN) and the client retries.
 * Game randomness (shuffle/dice/roll) is separate and MUST be server-side crypto (architecture §16).
 */
export function randomRoomCode(rand: () => number = Math.random): string {
  let code = "";
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
    code += ROOM_CODE_ALPHABET[Math.floor(rand() * ROOM_CODE_ALPHABET.length)];
  }
  return code;
}
