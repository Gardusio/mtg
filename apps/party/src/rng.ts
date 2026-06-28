// Server-side RNG. ALL game randomness (shuffle, dice, roll, seed) must be server-side
// (architecture.md §16). Uses Web Crypto (crypto.getRandomValues), available in both the Workers
// runtime and Node (for tests). A deterministic seedable variant exists for tests ONLY.

export interface Rng {
  /** Uniform integer in [0, maxExclusive), free of modulo bias. */
  int(maxExclusive: number): number;
  /** Die result in 1..sides inclusive. */
  rollDie(sides: number): number;
  /** Fisher–Yates; returns a NEW shuffled array (input untouched). */
  shuffle<T>(arr: readonly T[]): T[];
}

function uniformInt(maxExclusive: number, next32: () => number): number {
  if (!Number.isInteger(maxExclusive) || maxExclusive <= 0) {
    throw new Error(`maxExclusive must be a positive integer, got ${maxExclusive}`);
  }
  // Rejection sampling against the largest multiple of maxExclusive below 2^32.
  const limit = Math.floor(0x100000000 / maxExclusive) * maxExclusive;
  let x = next32();
  while (x >= limit) x = next32();
  return x % maxExclusive;
}

function makeRngFrom(next32: () => number): Rng {
  const int = (maxExclusive: number) => uniformInt(maxExclusive, next32);
  return {
    int,
    rollDie: (sides: number) => int(sides) + 1,
    shuffle<T>(arr: readonly T[]): T[] {
      const a = arr.slice();
      for (let i = a.length - 1; i > 0; i--) {
        const j = int(i + 1);
        const tmp = a[i];
        a[i] = a[j];
        a[j] = tmp;
      }
      return a;
    },
  };
}

/** Crypto-backed RNG for production (the Durable Object). */
export function makeRng(): Rng {
  return makeRngFrom(() => {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return buf[0];
  });
}

/**
 * Deterministic, seedable RNG (mulberry32) for TESTS ONLY — never used for real game state.
 * Lets roll/seed tests assert exact, reproducible outcomes.
 */
export function makeTestRng(seed: number): Rng {
  let s = seed >>> 0;
  return makeRngFrom(() => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (t ^ (t >>> 14)) >>> 0;
  });
}
