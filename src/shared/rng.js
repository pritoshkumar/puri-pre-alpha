// Deterministic randomness. Every modelled (non-observed) choice must come from here, seeded by a stable
// feature id, so that the same building looks the same on every load, in the tester and in the renderer.
// Never use Math.random() for world content.

/** 32-bit FNV-1a over the string form of the arguments, with a final avalanche. */
export function hash32(...parts) {
  let h = 0x811c9dc5;
  const s = parts.join('|');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

export class Rng {
  /** @param {...(string|number)} seedParts */
  constructor(...seedParts) {
    this.seed = hash32(...seedParts);
    this.state = this.seed;
  }

  /** Independent stream that does not disturb this one: use one per sub-system (e.g. 'windows', 'roof'). */
  fork(label) {
    return new Rng(this.seed, label);
  }

  /** This stream from here on, without moving it: for plans that are kept and may be carried out more than once. */
  copy() {
    const other = new Rng();
    other.seed = this.seed;
    other.state = this.state;
    return other;
  }

  /** Uniform in [0, 1). mulberry32. */
  float() {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  range(min, max) {
    return min + (max - min) * this.float();
  }

  /** Integer in [min, max], both inclusive. */
  int(min, max) {
    return min + Math.floor(this.float() * (max - min + 1));
  }

  chance(probability) {
    return this.float() < probability;
  }

  pick(items) {
    return items[Math.floor(this.float() * items.length)];
  }

  /** @param {Array<[item: any, weight: number]>} entries */
  weighted(entries) {
    let total = 0;
    for (const [, w] of entries) total += w;
    let r = this.float() * total;
    for (const [item, w] of entries) {
      r -= w;
      if (r < 0) return item;
    }
    return entries[entries.length - 1][0];
  }

  /** Approximately normal, clamped to +/- 3 sigma. */
  gaussian(mean = 0, sigma = 1) {
    let s = 0;
    for (let i = 0; i < 6; i++) s += this.float();
    return mean + Math.max(-3, Math.min(3, (s - 3) * Math.SQRT2)) * sigma;
  }
}
