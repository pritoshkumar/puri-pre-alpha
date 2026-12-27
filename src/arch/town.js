// What the surroundings say about a building that has no attributes of its own: which street it stands on and where along
// it, how much room there is up to the carriageway, how far it is from the temple, the sea and Bada Danda. Distances and
// street classes are derived from the map; what follows from them for a building's looks is modelled.
//
// Build it once per worker from data/world and hand it to buildBuilding as ctx.town. Everything works without it, only
// blander: no street classes, no Bada Danda paint scheme, no beach front, nothing that stands out in front of shops.

/** roads.json marks Bada Danda with `street`, also where OSM gives its eastern part no name; see pipeline/osm/decisions.json. */
const GRAND_STREET = 'grand-road';
const GRAND = /\bgrand\s+road\b|\bbada\s?-?\s?danda\b/i;
const GRAND_OR = /ବଡ(଼)?\s*ଦାଣ୍ଡ/;
/** The other street whose Odia name was published, see src/signage/catalogue.js. */
const TIRTHA = /\bchakra\s?-?\s?tirtha\b/i;

/** Shree Jagannath Temple in world metres; the frame's origin was chosen beside it (src/shared/world_config.js). */
const TEMPLE = [-21, 22];

export const MAIN_STREETS = new Set(['trunk', 'primary', 'secondary', 'tertiary']);

/**
 * @typedef {object} Town
 * @property {(seg: string | null) => ({cls: string, width: number | null, grand: boolean, way: string, motor: boolean, address: 'danda' | 'chakratirtha' | null} | null)} street
 *   `address`: what the sign atlas has for boards on this street, see src/signage/town_atlas.js
 * @property {(x: number, z: number) => number} toTemple
 * @property {[number, number]} temple
 * @property {(x: number, z: number) => number} toSea  Infinity when no coastline is known
 * @property {(x: number, z: number) => ({seg: string, dist: number, dx: number, dz: number} | null)} grandRoad
 *   nearest point of Bada Danda's centreline, with the direction towards it; null beyond GRAND_REACH
 * @property {(seg: string | null, x: number, z: number) => ({street: string, s: number, side: 1 | -1, dx: number, dz: number} | null)} along
 *   how far along its street a point beside a segment is, in metres; the count runs on where a street changes its id. With the
 *   direction of the street there
 * @property {(x: number, z: number) => ({gap: number, motor: boolean} | null)} toKerb
 *   metres to the nearest edge of a carriageway, sidewalk or footpath, negative on it; null beyond KERB_REACH
 * @property {(street: string) => ([number, number] | null)} middle  the middle of a whole street, by the name that `along` gives
 * @property {[number, number] | null} axis  direction in which Bada Danda runs, from the temple outwards
 * @property {(ring: Array<[number, number]>) => boolean} onWay
 *   does this outline come closer than WAY to a line that people walk along, its ends included?
 */

/** Quarter of the town that a place off Bada Danda belongs to. @param {Town} town */
export const quarterOf = (town, x, z) => (town.toSea(x, z) < 330 ? 'beach' : town.toTemple(x, z) < 900 ? 'old_town' : 'town');

/** What a house puts in front of its mapped outline leaves this much room beside every walking line, in metres. */
export const WAY = 0.6;

/** Bada Danda is reported to be 40 to 75 m wide between the houses, so the row along it stands this far from the centreline. */
export const GRAND_REACH = 42;
const KERB_REACH = 14;
const CELL = 20;

/** Two streets are one when the way ahead turns by less than this. */
const STRAIGHT_ON = Math.cos((48 * Math.PI) / 180);

/**
 * Streets as people see them: segments that run on into each other, across junctions and changes of id.
 * @returns {Map<string, {street: string, from: number, dir: 1 | -1, line: any[], cum: number[]}>} by segment id; `from` is the
 *   distance along the street at the first point of the segment, `dir` whether it counts up or down along the segment
 */
function runs(segments) {
  const list = segments.filter((s) => s.line?.length > 1).map((s) => {
    const cum = [0];
    for (let i = 1; i < s.line.length; i++) cum.push(cum[i - 1] + Math.hypot(s.line[i][0] - s.line[i - 1][0], s.line[i][1] - s.line[i - 1][1]));
    return { s, cum, length: cum[cum.length - 1], next: [null, null] };
  });
  const nodes = new Map();
  list.forEach((r) => {
    const { line } = r.s;
    const n = line.length;
    [[line[0], line[1], r.s.n0], [line[n - 1], line[n - 2], r.s.n1]].forEach(([p, q, node], end) => {
      const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      const key = node ?? `${p[0].toFixed(1)},${p[1].toFixed(1)}`;
      if (!nodes.has(key)) nodes.set(key, []);
      nodes.get(key).push({ r, end, dx: (q[0] - p[0]) / l, dz: (q[1] - p[1]) / l });
    });
  });
  for (const ends of nodes.values()) {
    const pairs = [];
    ends.forEach((a, i) => ends.slice(i + 1).forEach((b) => {
      const straight = -(a.dx * b.dx + a.dz * b.dz);
      if (a.r === b.r || straight < STRAIGHT_ON) return;
      const [p, q] = [a.r.s, b.r.s];
      pairs.push({ a, b, score: straight + (wayOf(p.id) === wayOf(q.id) ? 0.5 : 0) + (p.name?.en && p.name.en === q.name?.en ? 0.3 : 0) + (p.cls === q.cls ? 0.1 : 0) });
    }));
    pairs.sort((p, q) => q.score - p.score);
    const used = new Set();
    for (const { a, b } of pairs) {
      if (used.has(a) || used.has(b)) continue;
      used.add(a).add(b);
      a.r.next[a.end] = b;
      b.r.next[b.end] = a;
    }
  }
  const out = new Map();
  for (const first of list) {
    if (out.has(first.s.id)) continue;
    // Back to where the street begins, or once round a closed one.
    let at = { r: first, end: 0 };
    for (let q = at.r.next[at.end]; q && q.r !== first; q = at.r.next[at.end]) at = { r: q.r, end: 1 - q.end };
    const street = at.r.s.id;
    let from = 0;
    while (at && !out.has(at.r.s.id)) {
      const { r, end } = at;
      out.set(r.s.id, { street, from: end === 0 ? from : from + r.length, dir: end === 0 ? 1 : -1, line: r.s.line, cum: r.cum });
      from += r.length;
      const q = r.next[1 - end];
      at = q && { r: q.r, end: q.end };
    }
  }
  return out;
}

/** Least distance between a polygon and the pieces of walking lines near it is below `least`, or a line enters it. */
function reaches(ring, pieces, least) {
  const n = ring.length;
  const toPiece = (x, z, ax, az, lx, lz) => {
    const t = Math.max(0, Math.min(1, ((x - ax) * lx + (z - az) * lz) / (lx * lx + lz * lz || 1)));
    return Math.hypot(ax + lx * t - x, az + lz * t - z);
  };
  const inside = (x, z) => {
    let odd = false;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const [[xi, zi], [xj, zj]] = [ring[i], ring[j]];
      if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) odd = !odd;
    }
    return odd;
  };
  for (const { ax, az, lx, lz } of pieces) {
    const [bx, bz] = [ax + lx, az + lz];
    if (inside(ax, az) || inside(bx, bz)) return true;
    for (let i = 0; i < n; i++) {
      const [p, q] = [ring[i], ring[(i + 1) % n]];
      const [mx, mz] = [q[0] - p[0], q[1] - p[1]];
      if (toPiece(p[0], p[1], ax, az, lx, lz) < least || toPiece(ax, az, p[0], p[1], mx, mz) < least || toPiece(bx, bz, p[0], p[1], mx, mz) < least) return true;
      const side = (x, z) => mx * (z - p[1]) - mz * (x - p[0]);
      const other = (x, z) => lx * (z - az) - lz * (x - ax);
      if (side(ax, az) * side(bx, bz) < 0 && other(p[0], p[1]) * other(q[0], q[1]) < 0) return true;
    }
  }
  return false;
}

/** Nearest point of a polyline: distance, piece and place on it. */
function nearestOn(line, x, z) {
  let best = { d2: Infinity, i: 0, t: 0 };
  for (let i = 0; i + 1 < line.length; i++) {
    const [ax, az] = line[i];
    const lx = line[i + 1][0] - ax;
    const lz = line[i + 1][1] - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * lx + (z - az) * lz) / (lx * lx + lz * lz || 1)));
    const d2 = (ax + lx * t - x) ** 2 + (az + lz * t - z) ** 2;
    if (d2 < best.d2) best = { d2, i, t };
  }
  return best;
}

/**
 * @param {object} [world]
 * @param {Array<object>} [world.segments]  roads.json segments
 * @param {Array<Array<[number, number]>>} [world.coastline] coast.json coastline
 * @param {Array<object>} [world.landmarks] landmarks.json
 * @param {{edges: Array<object>}} [world.graph] graph.json: where people walk. Without it, along every segment open to them.
 * @returns {Town}
 */
export function createTown({ segments = [], coastline = [], landmarks = [], graph = null } = {}) {
  const streets = new Map();
  const danda = [];
  const cells = new Map();
  for (const s of segments) {
    const grand = s.street === GRAND_STREET || GRAND.test(s.name?.en ?? '') || GRAND_OR.test(s.name?.or ?? '');
    const address = grand ? 'danda' : TIRTHA.test(s.name?.en ?? '') ? 'chakratirtha' : null;
    streets.set(s.id, { cls: s.cls ?? null, width: s.width ?? null, grand, way: wayOf(s.id), motor: s.motor !== false, address });
    const half = (s.width ?? 3) / 2 + Math.max(s.sidewalk?.l ?? 0, s.sidewalk?.r ?? 0);
    for (let i = 0; i + 1 < (s.line?.length ?? 0); i++) {
      const [a, b] = [s.line[i], s.line[i + 1]];
      if (grand) danda.push({ seg: s.id, a, b });
      const piece = { ax: a[0], az: a[1], lx: b[0] - a[0], lz: b[1] - a[1], half, motor: s.motor !== false };
      const reach = KERB_REACH + half;
      for (let ix = Math.floor((Math.min(a[0], b[0]) - reach) / CELL); ix <= Math.floor((Math.max(a[0], b[0]) + reach) / CELL); ix++) {
        for (let iz = Math.floor((Math.min(a[1], b[1]) - reach) / CELL); iz <= Math.floor((Math.max(a[1], b[1]) + reach) / CELL); iz++) {
          const key = ix * 65536 + iz;
          if (!cells.has(key)) cells.set(key, []);
          cells.get(key).push(piece);
        }
      }
    }
  }
  const ways = new Map();
  const lines = new Map(segments.map((s) => [s.id, s.line]));
  for (const line of graph?.edges ? graph.edges.map((e) => e.line ?? lines.get(e.seg)) : segments.filter((s) => s.foot !== false).map((s) => s.line)) {
    for (let i = 0; i + 1 < (line?.length ?? 0); i++) {
      const [a, b] = [line[i], line[i + 1]];
      const piece = { ax: a[0], az: a[1], lx: b[0] - a[0], lz: b[1] - a[1] };
      for (let ix = Math.floor((Math.min(a[0], b[0]) - WAY) / CELL); ix <= Math.floor((Math.max(a[0], b[0]) + WAY) / CELL); ix++) {
        for (let iz = Math.floor((Math.min(a[1], b[1]) - WAY) / CELL); iz <= Math.floor((Math.max(a[1], b[1]) + WAY) / CELL); iz++) {
          const key = ix * 65536 + iz;
          if (!ways.has(key)) ways.set(key, []);
          ways.get(key).push(piece);
        }
      }
    }
  }
  const places = runs(segments);
  const middles = new Map();
  for (const { street, line, cum } of places.values()) {
    const sum = middles.get(street) ?? [0, 0, 0];
    for (let i = 0; i + 1 < line.length; i++) {
      const l = cum[i + 1] - cum[i];
      sum[0] += (l * (line[i][0] + line[i + 1][0])) / 2;
      sum[1] += (l * (line[i][1] + line[i + 1][1])) / 2;
      sum[2] += l;
    }
    middles.set(street, sum);
  }
  const temple = landmarks.find((l) => l.kind !== 'gate' && /jagannath/i.test(l.name?.en ?? '') && Number.isFinite(l.x));
  const [tx, tz] = temple ? [temple.x, temple.z] : TEMPLE;
  const ends = danda.flatMap(({ a, b }) => [a, b]).sort((p, q) => Math.hypot(p[0] - tx, p[1] - tz) - Math.hypot(q[0] - tx, q[1] - tz));
  const axis = ends.length ? [ends[ends.length - 1][0] - ends[0][0], ends[ends.length - 1][1] - ends[0][1]] : null;

  // Distances are only ever compared with some hundred metres, so a coarse shore line is enough.
  const shore = [];
  for (const line of coastline) {
    let last = null;
    line.forEach((p, i) => {
      if (last && i < line.length - 1 && Math.hypot(p[0] - last[0], p[1] - last[1]) < 40) return;
      if (last) shore.push(last[0], last[1], p[0], p[1]);
      last = p;
    });
  }
  return {
    street: (seg) => (seg === null ? null : (streets.get(seg) ?? null)),
    toTemple: (x, z) => Math.hypot(x - tx, z - tz),
    temple: [tx, tz],
    axis: axis && axis.map((v) => v / (Math.hypot(...axis) || 1)),
    middle(street) {
      const sum = middles.get(street);
      return sum && sum[2] > 0 ? [sum[0] / sum[2], sum[1] / sum[2]] : null;
    },
    along(seg, x, z) {
      const run = places.get(seg);
      if (!run) return null;
      const { line, cum, from, dir } = run;
      const { i, t } = nearestOn(line, x, z);
      const [a, b] = [line[i], line[i + 1]];
      const [lx, lz] = [(b[0] - a[0]) / (cum[i + 1] - cum[i] || 1), (b[1] - a[1]) / (cum[i + 1] - cum[i] || 1)];
      const left = lx * (z - a[1]) - lz * (x - a[0]) > 0;
      // Round the head of a dead end, and round the outside of a bend, the count goes on along the ring of houses there.
      const at = t === 0 ? i : t === 1 ? i + 1 : -1;
      let round = 0;
      let [dx, dz] = [lx, lz];
      if (at >= 0) {
        const [p, q] = [line[Math.max(0, at - 1)], line[Math.min(line.length - 1, at + 1)]];
        const v = line[at];
        const [m, n] = [Math.hypot(v[0] - p[0], v[1] - p[1]) || Infinity, Math.hypot(q[0] - v[0], q[1] - v[1]) || Infinity];
        [dx, dz] = [(v[0] - p[0]) / m + (q[0] - v[0]) / n, (v[1] - p[1]) / m + (q[1] - v[1]) / n];
        const [ex, ez] = [x - v[0], z - v[1]];
        round = Math.hypot(ex, ez) * Math.atan2(ex * dx + ez * dz, Math.abs(dx * ez - dz * ex));
      }
      return { street: run.street, s: from + dir * (cum[i] + (cum[i + 1] - cum[i]) * t + round), side: left === dir > 0 ? 1 : -1, dx: dx * dir, dz: dz * dir };
    },
    toKerb(x, z) {
      let best = null;
      for (const p of cells.get(Math.floor(x / CELL) * 65536 + Math.floor(z / CELL)) ?? []) {
        const t = Math.max(0, Math.min(1, ((x - p.ax) * p.lx + (z - p.az) * p.lz) / (p.lx * p.lx + p.lz * p.lz || 1)));
        const gap = Math.hypot(p.ax + p.lx * t - x, p.az + p.lz * t - z) - p.half;
        if (gap < KERB_REACH && (best === null || gap < best.gap)) best = { gap, motor: p.motor };
      }
      return best;
    },
    onWay(ring) {
      const [xs, zs] = [ring.map((q) => q[0]), ring.map((q) => q[1])];
      for (let ix = Math.floor(Math.min(...xs) / CELL); ix <= Math.floor(Math.max(...xs) / CELL); ix++) {
        for (let iz = Math.floor(Math.min(...zs) / CELL); iz <= Math.floor(Math.max(...zs) / CELL); iz++) {
          const pieces = ways.get(ix * 65536 + iz);
          if (pieces && reaches(ring, pieces, WAY)) return true;
        }
      }
      return false;
    },
    grandRoad(x, z) {
      let best = null;
      let least = GRAND_REACH * GRAND_REACH;
      for (const { seg, a, b } of danda) {
        const lx = b[0] - a[0];
        const lz = b[1] - a[1];
        const t = Math.max(0, Math.min(1, ((x - a[0]) * lx + (z - a[1]) * lz) / (lx * lx + lz * lz || 1)));
        const dx = a[0] + lx * t - x;
        const dz = a[1] + lz * t - z;
        const d2 = dx * dx + dz * dz;
        if (d2 < least) [least, best] = [d2, { seg, dx, dz }];
      }
      if (!best) return null;
      const dist = Math.sqrt(least) || 1e-6;
      return { seg: best.seg, dist, dx: best.dx / dist, dz: best.dz / dist };
    },
    toSea(x, z) {
      let best = Infinity;
      for (let i = 0; i < shore.length; i += 4) {
        const dx = shore[i + 2] - shore[i];
        const dz = shore[i + 3] - shore[i + 1];
        const l2 = dx * dx + dz * dz || 1;
        const t = Math.max(0, Math.min(1, ((x - shore[i]) * dx + (z - shore[i + 1]) * dz) / l2));
        const ex = x - shore[i] - t * dx;
        const ez = z - shore[i + 1] - t * dz;
        const d2 = ex * ex + ez * ez;
        if (d2 < best) best = d2;
      }
      return Math.sqrt(best);
    },
  };
}

/** 'way/123#0' -> 'way/123': all pieces of a street share its character. */
export const wayOf = (seg) => {
  const cut = seg.indexOf('#');
  return cut < 0 ? seg : seg.slice(0, cut);
};

export const NOWHERE = createTown();
