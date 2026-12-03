/** A reproducible PRNG, including for a zero seed. */
export function createRng(seed: number): () => number {
  let word = seed >>> 0;
  return () => {
    word = (word + 0x6D2B79F5) >>> 0;
    let mixed = Math.imul(word ^ (word >>> 15), word | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 0x100000000;
  };
}
