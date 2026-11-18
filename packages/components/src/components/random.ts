import { RowType } from '../types/Data';

/**
 * FNV-1a over UTF-16 code units. The seed is opaque, so it is hashed rather
 * than parsed: any string is a valid seed, and no caller has to police it.
 */
const hashSeed = (seed: string): number => {
  let hash = 0x811c9dc5;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
};

/** mulberry32 — a 32-bit PRNG, deterministic for a given state. */
const mulberry32 = (state: number) => {
  let a = state;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/**
 * `count` distinct rows of `rows`, in an order that depends only on `seed`.
 * Partial Fisher-Yates: the first `count` slots of the permutation, so asking
 * for more rows extends the list instead of reshuffling it.
 */
export const getRandomItems = (
  rows: RowType[],
  pageSize: number,
  seed: string
): RowType[] => {
  const count = Math.min(pageSize, rows.length);
  if (count <= 0) return [];

  const random = mulberry32(hashSeed(seed));
  const pool = [...rows];
  for (let i = 0; i < count; i += 1) {
    const j = i + Math.floor(random() * (pool.length - i));
    const picked = pool[j];
    pool[j] = pool[i];
    pool[i] = picked;
  }
  return pool.slice(0, count);
};

/** A fresh, short, URL-friendly seed. Only used to *choose* a seed. */
export const newSeed = (): string =>
  Math.floor(Math.random() * 0x100000000).toString(36);
