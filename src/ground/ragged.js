// Pieces with an outline that is nowhere straight: stations [s, t0, t1] along them, between which both sides run straight. For
// whatever has been laid or broken by hand.

import { split } from './regions.js';
import { extent, slices } from './streets.js';

const has = (region) => region.length > 0;

/**
 * Stations of a piece from s0 to s1 and from t0 to t1, about every `step` metres. Its sides sway, and towards both ends it
 * narrows to the line t = `tip`, if there is one.
 * @param {(salt: number) => number} q 0..1, for salts from 100 to 400
 * @returns {number[][]} [s, t0, t1] each
 */
export function ragged(q, s0, s1, t0, t1, step, sway, tip = null) {
  const n = Math.max(3, Math.round((s1 - s0) / step));
  return Array.from({ length: n + 1 }, (_, j) => {
    const wide = tip === null ? 1 : [0.4, 0.86][Math.min(j, n - j)] ?? 1;
    const side = (t, salt) => (tip === null ? t : tip + (t - tip) * wide) + sway * (2 * q(salt + j) - 1);
    const s = j === 0 || j === n ? j : j + 0.5 * (q(300 + j) - 0.5);
    return [s0 + (s / n) * (s1 - s0), side(t0, 100), side(t1, 200)];
  });
}

/** The form that is 0 on the line through (s0, t0) and (s1, t1) and positive where t is larger. */
function lineThrough(leg, s0, t0, s1, t1) {
  const slope = (t1 - t0) / (s1 - s0);
  const l = Math.sqrt(1 + slope * slope);
  const form = [0, 1, 2].map((k) => (leg.t[k] - slope * leg.s[k]) / l);
  form[2] -= (t0 - slope * s0) / l;
  return form;
}

/**
 * Cut a ragged piece out of a region.
 * @param {{s: number[], t: number[]}} leg
 * @param {number[][]} stations see ragged()
 * @returns {number[][][]} its pieces; what lies around them goes to `rest`
 */
export function cutOut(region, leg, stations, rest) {
  const [lo, hi] = extent(region, leg.t);
  // Where neither side of a stretch crosses the region it need not be cut lengthwise, nor from the next stretch like it.
  const runs = [{ from: -Infinity, kind: 'out' }];
  for (let j = 1; j < stations.length; j++) {
    const [p, q] = [stations[j - 1], stations[j]];
    const out = hi <= Math.min(p[1], q[1]) || lo >= Math.max(p[2], q[2]);
    const kind = out ? 'out' : lo >= Math.max(p[1], q[1]) && hi <= Math.min(p[2], q[2]) ? 'in' : 'cut';
    if (kind === 'cut' || kind !== runs.at(-1).kind) runs.push({ from: p[0], kind, p, q });
  }
  if (runs.at(-1).kind !== 'out') runs.push({ from: stations.at(-1)[0], kind: 'out' });
  const inside = [];
  slices(region, leg.s, runs.slice(1).map(({ from }) => from)).forEach((part, i) => {
    if (!has(part)) return;
    const { kind, p, q } = runs[i];
    if (kind !== 'cut') {
      (kind === 'in' ? inside : rest).push(part);
      return;
    }
    const [above, below] = split(part, ...lineThrough(leg, p[0], p[1], q[0], q[1]));
    if (has(below)) rest.push(below);
    if (!has(above)) return;
    const [beyond, own] = split(above, ...lineThrough(leg, p[0], p[2], q[0], q[2]));
    if (has(beyond)) rest.push(beyond);
    if (has(own)) inside.push(own);
  });
  return inside;
}
