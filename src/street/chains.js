// Mapped streets as long lines with two sides, along which rows of things stand.

import { RULES } from './placing.js';

/** The pieces of one mapped street that follow each other, as one line. */
export class Chain {
  constructor(segments) {
    this.segments = segments;
    this.points = segments.flatMap((s, i) => (i === 0 ? s.line : s.line.slice(1)));
    this.parts = [];
    let s0 = 0;
    for (const seg of segments) {
      for (let i = 1; i < seg.line.length; i++) {
        const [a, b] = [seg.line[i - 1], seg.line[i]];
        const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (length < 1e-6) continue;
        this.parts.push({ seg, a, s0, length, dx: (b[0] - a[0]) / length, dz: (b[1] - a[1]) / length, clear: [seg.clear[i - 1], seg.clear[i]] });
        s0 += length;
      }
    }
    this.length = s0;
    /** Places of the nodes between the pieces and at the ends. */
    this.nodes = [{ s: 0, node: segments[0].n0 }];
    for (const seg of segments) {
      const last = this.parts.filter((p) => p.seg === seg).at(-1);
      if (last) this.nodes.push({ s: last.s0 + last.length, node: seg.n1 });
    }
  }

  part(s) {
    const { parts } = this;
    let i = 0;
    while (i + 1 < parts.length && parts[i + 1].s0 <= s) i++;
    return parts[i];
  }

  /** Free width from the middle of the street to houses and walls on the left (0) or right (1), from s - by to s + by. */
  clear(s, side, by = 0.6) {
    let least = 30;
    for (const t of [s - by, s, s + by]) {
      const p = this.part(Math.max(0, Math.min(this.length, t)));
      least = Math.min(least, p.clear[t - p.s0 < p.length / 2 ? 0 : 1][side]);
    }
    return least;
  }

  /** Place `offset` m from the middle of the street on the left (side 0) or right (1); yaw looks across the street. */
  beside(s, side, offset) {
    const p = this.part(s);
    const k = side === 0 ? 1 : -1;
    const t = s - p.s0;
    return { x: p.a[0] + p.dx * t + k * p.dz * offset, z: p.a[1] + p.dz * t - k * p.dx * offset, offset, yaw: Math.atan2(-k * p.dz, k * p.dx) };
  }

  /** Place of a pole or lamp at the edge of the carriageway. */
  spot(s, side, r) {
    return this.beside(s, side, this.part(s).seg.width / 2 + RULES.road + 0.02 + r);
  }
}

const known = new WeakMap();

/** The streets on which vehicles drive, without bridges, stairs and what lies outside the modelled area. @returns {Chain[]} */
export function chainsOf(roads) {
  let out = known.get(roads);
  if (out) return out;
  known.set(roads, (out = []));
  let chain = [];
  const close = () => {
    if (chain.length) out.push(new Chain(chain));
    chain = [];
  };
  for (const s of roads.segments) {
    const last = chain.at(-1);
    if (last && !(s.way === last.way && s.n0 === last.n1 && s.cls === last.cls)) close();
    if (s.inside && s.motor && !s.steps && !s.bridge && !s.tunnel && !s.covered && s.line.length > 1) chain.push(s);
    else close();
  }
  close();
  return out;
}
