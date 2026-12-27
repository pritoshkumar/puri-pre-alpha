// Outlines traced by machine carry spikes: a wall that runs two metres past the corner of its house and comes back a hand's
// breadth beside itself. Nothing was ever built like that, and at a bend such a spike stops people and vehicles in the middle of
// the street. They are left out where an outline is read, so that solids, walls, roofs and the far level agree. The data files
// keep them.

import { signedArea } from '../shared/polygon.js';

/** Sides closer to each other than this for more than RUN are no building (metres). */
const THIN = 0.2;
const RUN = 0.4;
/** A nose at most this wide where it leaves the wall, and at least so many times as long, goes as a whole. */
const NOSE = { wide: 0.6, times: 1.8 };
/** Its tip may be a corner or an edge as short as this. */
const TIP = 0.25;
/** No outline loses more of its area. */
const MOST = 0.06;

const away = (p, q) => Math.hypot(q[0] - p[0], q[1] - p[1]);
const between = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];

/**
 * One side of a spike, walked from its tip.
 * @param {any[]} ring corners @param {number} k where the tip ends on this side @param {1 | -1} dir
 */
function side(ring, k, dir) {
  const n = ring.length;
  const cum = [0];
  for (let i = 1; i < Math.min(n - 1, 6); i++) cum.push(cum[i - 1] + away(ring[(k + dir * (i - 1) + n * 8) % n].p, ring[(k + dir * i + n * 8) % n].p));
  return {
    cum,
    index: (i) => (k + dir * i + n * 8) % n,
    at(d) {
      let i = 1;
      while (i + 1 < cum.length && d > cum[i] + 1e-9) i++;
      return between(ring[this.index(i - 1)].p, ring[this.index(i)].p, Math.min(1, (d - cum[i - 1]) / (cum[i] - cum[i - 1] || 1)));
    },
  };
}

/** Does the outline turn outwards at corner k? */
function reflex(ring, k, sign) {
  const n = ring.length;
  const [a, b, c] = [ring[(k + n - 1) % n].p, ring[k].p, ring[(k + 1) % n].p];
  const turn = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
  return turn * sign < -0.17 * away(a, b) * away(b, c);
}

/** How far from the tip between corners k and k + wide a spike ends, or 0. */
function spikeAt(ring, k, wide, sign) {
  const n = ring.length;
  const left = side(ring, k, -1);
  const right = side(ring, (k + wide) % n, 1);
  const [a, b] = [left.at(Math.min(RUN, left.cum[1])), right.at(Math.min(RUN, right.cum[1]))];
  const [p, q] = [ring[k].p, ring[(k + wide) % n].p];
  const [ux, uz, vx, vz] = [a[0] - p[0], a[1] - p[1], b[0] - q[0], b[1] - q[1]];
  const [lu, lv] = [Math.hypot(ux, uz) || 1, Math.hypot(vx, vz) || 1];
  if ((ux * vx + uz * vz) / (lu * lv) < 0.82) return 0;
  // Seen from inside the tip points outwards.
  if (wide === 0 ? (vx * uz - vz * ux) * sign < 0 : reflex(ring, k, sign) || reflex(ring, (k + 1) % n, sign)) return 0;
  const width = (d) => away(left.at(d), right.at(d));
  let nose = 0;
  let thin = 0;
  const far = Math.min(left.cum[left.cum.length - 1], right.cum[right.cum.length - 1]);
  const stops = [...left.cum.slice(1).map((d, i) => [d, left.index(i + 1)]), ...right.cum.slice(1).map((d, i) => [d, right.index(i + 1)])].filter(([d]) => d <= far + 1e-9).sort((s, t) => s[0] - t[0]);
  let before = 0;
  for (const [d, corner] of stops) {
    const w = width(d);
    if (w <= THIN) thin = d;
    else if (thin === before) {
      const w0 = width(before);
      if (w0 < THIN) thin = before + ((d - before) * (THIN - w0)) / (w - w0);
    }
    if (w > NOSE.wide) break;
    if (d >= RUN && d >= NOSE.times * w && reflex(ring, corner, sign)) nose = d;
    before = d;
  }
  if (nose > 0) return nose;
  // A wedge: it counts from where its sides would have met.
  const w0 = wide === 0 ? 0 : width(0);
  const blunt = thin > 0 && w0 > 0 ? (w0 * thin) / Math.max(1e-6, width(thin) - w0) : 0;
  return thin + Math.max(0, Math.min(blunt, 1)) > RUN ? thin : 0;
}

/** Cut a ring off at a distance of d metres on both sides of a tip. */
function cutOff(ring, k, wide, d) {
  const n = ring.length;
  const left = side(ring, k, -1);
  const right = side(ring, (k + wide) % n, 1);
  /** Corners that go on either side, and where the cut meets the outline. */
  const meet = (s) => {
    let i = 1;
    while (i + 1 < s.cum.length && d > s.cum[i] + 1e-6) i++;
    return Math.abs(d - s.cum[i]) < 0.02 ? { gone: i, p: null } : { gone: i - 1, p: s.at(d), off: d - s.cum[i - 1] };
  };
  const [l, r] = [meet(left), meet(right)];
  const out = [];
  // From the first corner after the cut once round to the last one before it.
  const first = right.index(r.p ? r.gone + 1 : r.gone);
  const last = left.index(l.p ? l.gone + 1 : l.gone);
  for (let i = first; ; i = (i + 1) % n) {
    out.push(ring[i]);
    if (i === last) break;
    if (out.length > n) return null;
  }
  const end = out[out.length - 1];
  if (l.p) {
    // The wall before the cut is shorter now.
    const long = away(end.p, l.p);
    out[out.length - 1] = { ...end, open: end.open.map(([a, b, c]) => [a, Math.min(b, long), c]).filter(([a, b]) => b - a > 0.5) };
    out.push({ p: l.p, clear: end.clear, open: [], fronts: [] });
  } else out[out.length - 1] = { ...end, clear: ring[left.index(l.gone + 1)].clear, open: [], fronts: [] };
  if (r.p) {
    const source = ring[right.index(r.gone)];
    out.push({ ...source, p: r.p, open: source.open.map(([a, b, c]) => [Math.max(0, a - r.off), b - r.off, c]).filter(([a, b]) => b - a > 0.5) });
  }
  return out;
}

const cleaned = new WeakMap();

/**
 * The building without the spikes of its outline: itself, if there are none. What is known about an edge stays with the edge.
 * @param {any} building docs/ARCHITECTURE.md section 5
 */
export function withoutSpikes(building) {
  const known = cleaned.get(building);
  if (known) return known;
  const source = building.rings[0];
  const area = signedArea(source);
  const sign = Math.sign(area) || 1;
  const fronts = building.fronts ?? [];
  let ring = source.map((p, e) => ({ p, clear: building.edgeClear?.[e] ?? 10, open: (building.edgeOpen ?? []).filter((q) => q[0] === e).map(([, a, b, c]) => [a, b, c]), fronts: fronts.filter((q) => q.edge === e) }));
  let cuts = 0;
  for (let again = true; again && cuts < 12; ) {
    again = false;
    for (let k = 0; k < ring.length && ring.length > 3; k++) {
      const wide = away(ring[k].p, ring[(k + 1) % ring.length].p) <= TIP && ring.length > 4 ? 1 : 0;
      for (const w of wide ? [1, 0] : [0]) {
        const d = spikeAt(ring, k, w, sign);
        const next = d > 0 ? cutOff(ring, k, w, d) : null;
        if (!next || next.length < 3 || Math.abs(signedArea(next.map((q) => q.p)) - area) > MOST * Math.abs(area)) continue;
        ring = next;
        cuts++;
        again = true;
        break;
      }
      if (again) break;
    }
  }
  const out = cuts === 0 ? building : {
    ...building,
    rings: [ring.map((q) => q.p), ...building.rings.slice(1)],
    edgeClear: ring.map((q) => q.clear),
    edgeOpen: ring.flatMap((q, e) => q.open.map((o) => [e, ...o])),
    fronts: ring.flatMap((q, e) => q.fronts.map((f) => ({ ...f, edge: e }))).sort((a, b) => a.dist - b.dist),
  };
  cleaned.set(building, out);
  if (out !== building) cleaned.set(out, out);
  return out;
}
