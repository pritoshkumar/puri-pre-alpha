// Where things stand in the Shree Mandira Parikrama corridor. Plain places, no geometry, so that the builder, the tests and
// the walk graph work with the same list.
//
// PUBLISHED DESIGN FACTS, not an as-built survey: the order and width of the strips, which amenities there are, on which side
// and how large. MODELLED: where along a side they stand, what they look like, spacing of lamps, posts and trees.
// The corridor lies north, west and south of the wall only; the east side is the open forecourt of the Lion Gate.

import { closestOnLine, pointInPolygon, withWinding } from '../shared/polygon.js';
import { Rng } from '../shared/rng.js';
import { courtPlan } from './court_plan.js';
import { arcOf, dist, Frame, mix, range, rect } from './geom.js';

/** Strips from the wall outwards, metres. published [corridor-zones]. They add up to 72.5 m of the stated 75 m; the rest is unexplained. */
export const STRIPS = Object.freeze({
  green_buffer: Object.freeze([0, 7]), // 5 m of raised green, one foot high, and 2 m of paving
  inner_pradakshina: Object.freeze([7, 17]),
  landscape: Object.freeze([17, 31]),
  outer_pradakshina: Object.freeze([31, 39]),
  public_convenience: Object.freeze([39, 49]),
});
export const BED = Object.freeze({ from: 0.25, to: 5, soil: 0.305, kerb: 0.42 }); // soil: 1 ft, published; kerb modelled
export const SHELTER = 1.8; // half side: 13 m2, published
const ROAD_ROOM = 6.2; // m from the mapped ring road's centre line, which bounds the zone

/** Published amenities with a stated side and size. Only the function is named, never an operator. `at`: metres along the side. */
const AMENITIES = Object.freeze([
  { side: 'north', at: 32, area: 45, name: { en: 'Toilets', or: 'ଶୌଚାଳୟ' } },
  { side: 'north', at: 56, area: 26.7, name: { en: 'Kiosk', or: null } },
  { side: 'north', at: 76, area: 26.7, name: { en: 'ATM', or: 'ଏଟିଏମ୍' } },
  { side: 'west', at: -40, area: 45, name: { en: 'Toilets', or: 'ଶୌଚାଳୟ' } },
  { side: 'west', at: 26, area: 26.7, name: { en: 'Police', or: 'ପୋଲିସ' } },
  { side: 'west', at: 46, area: 26.7, name: { en: 'Kiosk', or: null } },
  { side: 'south', at: 34, area: 45, name: { en: 'Toilets', or: 'ଶୌଚାଳୟ' } },
  { side: 'south', at: -30, area: 26.7, name: { en: 'Kiosk', or: null } },
]);
const SHELTERS = Object.freeze([['west', -58], ['west', 58], ['south', 74], ['south', -24], ['south', -72]]);
export const BLOCK_DEPTH = 3.2; // m, modelled; the length follows from the published area

/** Parallel line outside an open line that keeps its distance around the corners. */
export function roundedOffset(line, d) {
  const normals = line.slice(1).map((q, i) => {
    const l = dist(line[i], q) || 1;
    return Math.atan2(-(q[0] - line[i][0]) / l, (q[1] - line[i][1]) / l);
  });
  return line.flatMap((p, i) => {
    const a = normals[Math.max(0, i - 1)];
    const b = normals[Math.min(i, normals.length - 1)];
    const turn = ((b - a + 3 * Math.PI) % (2 * Math.PI)) - Math.PI;
    const n = Math.max(1, Math.ceil(Math.abs(turn) / 0.2));
    const spots = Math.abs(turn) < 1e-3 ? [a] : range(n + 1, (k) => a + (turn * k) / n);
    return spots.map((t) => [p[0] + Math.cos(t) * d, p[1] + Math.sin(t) * d]);
  });
}

/** Points every `pitch` metres along a line, with the direction of the line. */
function along(line, pitch, start = pitch / 2) {
  const out = [];
  let next = start;
  let s = 0;
  for (let i = 0; i + 1 < line.length; i++) {
    const l = dist(line[i], line[i + 1]);
    while (l > 0 && next <= s + l) {
      const [x, z] = mix(line[i], line[i + 1], (next - s) / l);
      out.push({ x, z, tx: (line[i + 1][0] - line[i][0]) / l, tz: (line[i + 1][1] - line[i][1]) / l });
      next += pitch;
    }
    s += l;
  }
  return out;
}

/** @param {(id: string) => any} find entry of landmarks.json by id, or null */
export function corridorPlan(find) {
  const entry = find('parikrama-corridor');
  const zone = entry?.rings?.[0] ? withWinding(entry.rings[0]) : null;
  const strips = new Map((entry?.strips ?? []).map((s) => [s.id, s.polygons]));
  const plan = courtPlan(find);
  const { outer } = plan;
  const gates = Object.fromEntries(plan.gates.map((g) => [g.side, g]));

  // The side of the wall that has the corridor: from the south-east corner by south, west and north to the north-east corner.
  const most = (f) => outer.reduce((a, b) => (f(b) > f(a) ? b : a));
  const cornerAt = (p) => closestOnLine(...p, outer, true).along;
  const [se, ne] = [cornerAt(most(([x, z]) => x + z)), cornerAt(most(([x, z]) => x - z))];
  const wall = arcOf(outer, se, ne);
  const crossing = (side) => gates[side].house.halfWidth + 3.4; // room beside the gatehouse for its notice

  /** A place is good when it lies in its strip, clear of the ways to the gates and of the ring road. */
  const offWall = ([x, z]) => closestOnLine(x, z, outer, true).dist;
  const zoneEdge = zone ? zone.map((p, i) => [p, zone[(i + 1) % zone.length]]).filter(([p, q]) => Math.min(offWall(p), offWall(q)) > 1) : [];
  const free = (x, z, strip, room, beside = 0) => {
    if (strips.has(strip) && !range(8, (k) => (k / 4) * Math.PI).every((a) => strips.get(strip).some((rings) => pointInPolygon(x + Math.cos(a) * room, z + Math.sin(a) * room, rings)))) return false;
    if (zoneEdge.some(([p, q]) => closestOnLine(x, z, [p, q]).dist < ROAD_ROOM + room)) return false;
    return ['north', 'west', 'south'].every((side) => {
      const [lx, lz] = gates[side].lane.in([x, z]);
      return lz < 0 || lz > 80 || Math.abs(lx) > gates[side].house.halfWidth + 0.7 + room + beside;
    });
  };
  /** Frame at a distance d from the wall and s metres along a side from its gate, front (+z) away from the wall. */
  const beside = (side, s, d) => gates[side].lane.at(s, d);

  const shelters = SHELTERS.map(([side, s]) => beside(side, s, 24)).filter((f) => free(f.x, f.z, 'landscape', SHELTER + 0.6));
  const blocks = AMENITIES.map(({ side, at, area, name }) => {
    const frame = beside(side, at, STRIPS.public_convenience[0] + 0.5 + BLOCK_DEPTH / 2);
    return { frame: frame.at(0, 0, Math.PI), halfX: area / BLOCK_DEPTH / 2, halfZ: BLOCK_DEPTH / 2, name };
  }).filter(({ frame, halfX, halfZ }) => frame.ring(rect(halfX, halfZ)).every(([x, z]) => free(x, z, 'public_convenience', 0.3)));
  const apart = (x, z, room) => shelters.every((f) => Math.hypot(f.x - x, f.z - z) > SHELTER + 1.4 + room)
    && blocks.every(({ frame, halfX, halfZ }) => {
      const [lx, lz] = frame.in([x, z]);
      return Math.abs(lx) > halfX + room || Math.abs(lz) > halfZ + room;
    });

  const track = (d) => roundedOffset(wall, d);
  const lamps = [[16.5, 'inner_pradakshina', 16, 5], [31.5, 'outer_pradakshina', 16, 13]].flatMap(([d, strip, pitch, start]) =>
    along(track(d), pitch, start).filter((p) => free(p.x, p.z, strip, 0.2)).map((p) => new Frame(p.x, p.z, p.tz, -p.tx)));
  const bollards = along(track(7.4), 2.8, 1.4).filter((p) => free(p.x, p.z, 'inner_pradakshina', 0.18));
  const signs = ['north', 'west', 'south'].map((side) => beside(side, -(gates[side].house.halfWidth + 3), 17.8)).filter((f) => free(f.x, f.z, 'landscape', 0.3));

  const rng = new Rng('parikrama-corridor', 'trees');
  const trees = [[30, 'landscape', 8, 4], [40.1, 'public_convenience', 8, 8], [22.5, 'landscape', 13, 9]].flatMap(([d, strip, pitch, start]) =>
    along(track(d), pitch, start)
      .map((p) => {
        const s = rng.range(-0.8, 0.8);
        return { x: p.x + p.tx * s, z: p.z + p.tz * s, yaw: rng.range(0, Math.PI * 2), scale: rng.range(0.56, 0.8), kind: rng.int(0, 2) };
      })
      .filter((t) => free(t.x, t.z, strip, 0.5, 0.6) && apart(t.x, t.z, 1.4) && [...lamps, ...signs].every((l) => Math.hypot(l.x - t.x, l.z - t.z) > 1.6)));

  // Raised green at the foot of the wall, between the gates.
  const [s, w, n] = ['south', 'west', 'north'].map((side) => ({ along: gates[side].along, room: crossing(side) }));
  const total = outer.reduce((sum, p, i) => sum + dist(p, outer[(i + 1) % outer.length]), 0);
  const after = (a) => (a < se ? a + total : a);
  const beds = [
    [se + 0.4, after(s.along) - s.room],
    [after(s.along) + s.room, after(w.along) - w.room],
    [after(w.along) + w.room, after(n.along) - n.room],
    [after(n.along) + n.room, after(ne) - 0.4],
  ].map(([a, b]) => arcOf(outer, a, b)).map((line) => ({ line, ring: withWinding([...roundedOffset(line, BED.to), ...roundedOffset(line, BED.from).reverse()]) }));

  // Kerbs on both edges of the landscape strip, in the pieces that are free.
  const kerbs = [17.15, 30.85].flatMap((d) => {
    const pieces = [[]];
    for (const p of along(track(d), 1.5, 0.1)) {
      if (free(p.x, p.z, 'landscape', 0.12, 0.3)) pieces.at(-1).push([p.x, p.z]);
      else if (pieces.at(-1).length) pieces.push([]);
    }
    return pieces.filter((line) => line.length > 2);
  });

  return { zone, wall, gates, shelters, blocks, lamps, bollards, signs, trees, beds, kerbs };
}

/** Lamps in front of the east wall, on both sides of the Lion Gate. modelled */
export function forecourtLamps(find) {
  const { gates } = courtPlan(find);
  const { lane } = gates.find((g) => g.side === 'east');
  return [-62, -46, -30, 30, 46, 62, 78].map((s) => lane.at(s, 2.4));
}

export const LAMP_RADIUS = 0.17;
export const BOLLARD_RADIUS = 0.17;

/** Outlines a person cannot walk through on the paved strips and on the forecourt, for the walk graph. */
export function corridorObstacles(landmarks) {
  const find = (id) => landmarks.find((l) => l.id === id) ?? null;
  if (!find('parikrama-corridor')) return [];
  const { shelters, blocks, lamps, bollards, signs, trees } = corridorPlan(find);
  const round = (what, r) => ({ x, z }, i) => ({ id: `${what}-${i}`, ring: rect(r, r, x, z) });
  return [
    ...blocks.map(({ frame, halfX, halfZ }, i) => ({ id: `amenity-${i}`, ring: withWinding(frame.ring(rect(halfX, halfZ))) })),
    ...shelters.map((frame, i) => ({ id: `shelter-${i}`, ring: withWinding(frame.ring(rect(SHELTER, SHELTER))) })),
    ...signs.map((frame, i) => ({ id: `sign-${i}`, ring: withWinding(frame.ring(rect(1.3, 0.2))) })),
    ...[...lamps, ...forecourtLamps(find)].map(round('lamp', LAMP_RADIUS)),
    ...bollards.map(round('bollard', BOLLARD_RADIUS)),
    ...trees.map(round('tree', 0.2)),
  ];
}
