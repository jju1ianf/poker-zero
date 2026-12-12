import { Card, createDeck } from './cards.js';

/** Hash arbitrary string or number seed to a 32-bit unsigned integer */
export function hashSeed(seed: string | number): number {
  const str = String(seed);
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export interface DeterministicRng {
  /** Float in [0, 1) */
  next(): number;
  /** Integer in [0, maxExclusive) */
  nextInt(maxExclusive: number): number;
  /** Pick one item deterministically */
  pick<T>(items: readonly T[]): T;
}

/** Mulberry32 deterministic PRNG */
export function createRng(seed: string | number): DeterministicRng {
  let state = hashSeed(seed);
  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    nextInt(maxExclusive: number): number {
      if (maxExclusive <= 0) throw new Error(`maxExclusive must be > 0, got ${maxExclusive}`);
      return Math.floor(next() * maxExclusive);
    },
    pick<T>(items: readonly T[]): T {
      if (items.length === 0) throw new Error('Cannot pick from empty array');
      return items[Math.floor(next() * items.length)];
    },
  };
}

/** Deterministically shuffle a fresh 52-card deck using Fisher-Yates */
export function shuffleDeck(seed: string | number): Card[] {
  const deck = createDeck();
  const rng = createRng(seed);
  for (let i = deck.length - 1; i > 0; i--) {
    const j = rng.nextInt(i + 1);
    const tmp = deck[i];
    deck[i] = deck[j];
    deck[j] = tmp;
  }
  return deck;
}
