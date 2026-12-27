// The walled precinct of Shree Jagannath Temple as far as a visitor of this model can go: the outer wall (Meghanada Pacheri)
// with four real openings, and the open court behind it. The court ends at the inner wall, whose gates are closed
// (inner_wall.js). No interior, no worship and no deity is shown.
//
// Everything a person can walk on behind the outer wall is MODELLED: no survey of it is freely available.

import { withWinding } from '../shared/polygon.js';
import { courtPlan, PARAPET_HEIGHT } from './court_plan.js';
import { PRECINCT } from './facts.js';
import { buildForecourtBed } from './forecourt_bed.js';
import { moulded, offsetLine, rect, skin, tapered } from './geom.js';
import { closedDoor, kalasha, LIME, PAINT, pidhaCrown, pidhaRoof, WASHED } from './ornament.js';
import { outerWall } from './outer_wall.js';
import { limeWear } from './wear.js';

const KITCHEN_TOP = 9.1; // m above the road. derived

/** Levels above sea level used by all builders of the precinct. */
export function precinctLevels(work, plan) {
  const { x, z } = plan.gates.find((g) => g.side === 'east').lane;
  const road = work.ground(x, z);
  return { road, floor: road + PRECINCT.passageFloor, court: road + PRECINCT.courtLevel };
}

export function buildPrecinct(work) {
  const { lod, mb } = work;
  const plan = courtPlan((id) => work.find(id));
  const level = precinctLevels(work, plan);

  // Two small painted lions sit on the wall in front of the southern pavilion.
  const { frame: behind } = plan.pavilions.find((p) => p.form === 'loggia');
  const seats = [-3.6, 2.2].map((x) => behind.out([x, 5.4]));
  for (const { wall, court } of plan.quarters) {
    outerWall(work, wall, level, seats);
    mb.cap('stone_paving', [court], level.court, { ao: 0.95 });
    work.solid('court', court, level.road, level.court);
  }
  buildForecourtBed(work, plan, level.road);
  for (const gate of plan.gates) flight(work, gate, level);
  for (const { id, ring } of plan.parapets) {
    const profile = lod === 0 ? [[0, 0, 0.6, 0.8], [0, 0.3, 0.9, 0.3], [0, 0.8, 1, 0.5], [0.05, 0.83, 0.8, 0.6], [0.05, 0.96, 1, 0.3], [0.02, PARAPET_HEIGHT]] : [[0, 0, 0.6], [0, PARAPET_HEIGHT]];
    if (lod < 2) {
      const levels = moulded(ring, profile, { y: level.court });
      skin(mb, LIME.material, levels, { color: PAINT.cream, wear: limeWear(id, { column: lod === 0 ? 3 : Infinity }) });
      mb.cap(LIME.material, [levels.at(-1).ring], levels.at(-1).y, { color: PAINT.cream });
    }
    work.solid(id, ring, level.road, level.court + PARAPET_HEIGHT);
  }
  if (!plan.kitchenMapped) kitchen(work, plan.kitchen, level.court);
  for (const { frame, half, stacks, wall, form } of plan.pavilions) {
    mb.within(frame.matrix(level.court), () => {
      if (form) base(mb, { half, wall, lod });
      if (form === 'open') openPavilion(mb, { y: wall, lod });
      else if (form === 'loggia') loggia(mb, { half, y: wall, lod });
      else smallShrine(mb, { half, wall, stacks, lod });
    });
    work.solid('pavilion', rect(half, half), level.court, level.court + wall, frame);
  }

  const { lane } = plan.gates.find((g) => g.side === 'east');
  const [lx, lz] = lane.out([0, -30]);
  work.label({ en: 'Outer court (modelled, not surveyed)' }, lx, level.court + 2.5, lz, 'place', { src: 'modelled' });

  work.rests('outer wall, line', plan.basis.outer === 'osm' ? 'osm' : 'published', plan.basis.outer === 'osm' ? undefined : 'no outline given: 665 x 640 ft');
  work.rests('outer wall: 6.10 m to the walk on top, 7.32 m to the tips of the battlements, 1.83 m thick', 'published');
  work.rests('outer wall: limewashed band from 5.5 m, battlements 0.85 m high and 0.65 m wide, all of one form, size and colours of the blocks', 'derived', 'photographs of 2016 to 2026');
  work.rests('outer court, its level of 3.98 m above the road, paving, parapets', 'modelled');
  work.rests('steps inside the east gate: 22, rise 16.5 cm, middle fifteen 1.79 m deep', 'published', 'which of the seven small steps are above and below is modelled');
  work.rests('steps inside the other gates', 'modelled', 'length and place after the 1910 plan (north, south); 22 steps assumed');
  work.rests('two pavilions against the east wall: place, form and height of what rises above it', 'derived', '1910 plan and three photographs of 2020 to 2026, +/- 0.6 m; their closed lower storeys are modelled');
  work.rests('three small closed shrines', 'modelled');
}

/** The kitchen as a landmark of its own, where it is mapped. */
export function buildKitchen(work) {
  const plan = courtPlan((id) => work.find(id));
  kitchen(work, plan.kitchen, precinctLevels(work, plan).court);
}

/** Way behind a gate: the floor at gate level, the steps, and the walls that hold the court on both sides. */
function flight(work, { side, lane, cut, behindBody, flight: { halfWidth: w, foot, top, treads } }, level) {
  const { lod, mb } = work;
  const floor = rect(w, (behindBody - foot) / 2, 0, (behindBody + foot) / 2);
  work.solid('lane', floor, level.road, level.floor, lane);
  let below = level.floor;
  for (const { from, to, y } of treads) {
    work.solid(`steps-${side}`, rect(w, (from - to) / 2, 0, (from + to) / 2), level.road, level.road + y, lane);
  }
  mb.within(lane.matrix(), () => {
    if (lod === 2) {
      // Hidden behind the wall from everywhere at this distance: one slope is enough.
      mb.cap('stone_khondalite', [floor], level.floor, { ao: 0.8 });
      mb.quad('stone_khondalite', [-w, level.floor, foot], [w, level.floor, foot], [w, level.court, top], [-w, level.court, top], { ao: 0.8 });
    } else {
      mb.cap('stone_paving', [floor], level.floor - 0.004, { ao: 0.8 });
      for (const { from, to, y } of treads) {
        const at = level.road + y;
        mb.quad('stone_khondalite', [-w, below, from], [w, below, from], [w, at, from], [-w, at, from], { aos: [0.55, 0.55, 0.9, 0.9], uvOrigin: [-w, below] });
        mb.quad('stone_khondalite', [-w, at, from], [w, at, from], [w, at, to], [-w, at, to], { aos: [1, 1, 0.7, 0.7], uvOrigin: [-w, -from] });
        below = at;
      }
    }
    for (const line of [[[cut, behindBody], [w, behindBody], [w, top]], [[-w, top], [-w, behindBody], [-cut, behindBody]]]) {
      mb.walls('stone_khondalite', line, level.road, level.court, { closed: false, aoBottom: 0.5, aoTop: 0.95 });
    }
  });
}

/**
 * The great kitchen, seen from outside: a low limewashed block without windows around a yard that cannot be entered, its parapet dark with
 * mould. From the forecourt only the parapet is seen, as on two photographs of 2026.
 */
function kitchen(work, [outline, yard], y) {
  const { lod, mb } = work;
  const ring = withWinding(outline);
  const hole = yard ? withWinding(yard, false) : withWinding(ring.map(([x, z]) => {
    const [cx, cz] = ring.reduce(([a, b], p) => [a + p[0] / ring.length, b + p[1] / ring.length], [0, 0]);
    return [cx + (x - cx) * 0.6, cz + (z - cz) * 0.42];
  }), false);
  const height = KITCHEN_TOP - PRECINCT.courtLevel;
  const roof = height - 0.95;
  const parts = lod === 0
    ? [
        [3, [[0.1, 0, 0.5, 0.9], [0.1, 0.55, 0.9, 0.6], [0, 0.64, 0.7, 0.5], [0, roof - 0.2, 1, 0.35]]],
        [1.7, [[0, roof - 0.2, 0.8, 0.8], [0.14, roof - 0.12, 0.6, 1], [0.14, roof, 1, 1], [0, roof + 0.05, 0.7, 1], [0, height - 0.12, 1, 0.95], [0.06, height - 0.08, 0.8, 1], [0.06, height, 1, 1]]],
      ]
    : [[lod === 1 ? 6 : Infinity, [[0, 0, 0.6, 0.7], [0, roof, 1, 0.5], [0.08, roof, 0.8, 1], [0, height, 1, 0.95]]]];
  for (const [column, profile] of parts) skin(mb, WASHED.material, moulded(ring, profile, { y }), { color: WASHED.old, wear: limeWear('kitchen', { column, patchy: column < 2 }) });
  mb.walls('plaster_stained', hole, y, y + height, { color: 0xb9b3a8, aoBottom: 0.4, aoTop: 0.8 });
  mb.cap('roof_terrace', [lod === 0 ? offsetLine(ring, 0.06) : ring, hole], y + height, { color: 0xa8a29a });
  mb.cap('stone_paving', [hole.slice().reverse()], y + 0.02, { ao: 0.5 });
  // One shut door in the middle of every side.
  if (lod < 2) {
    ring.forEach((p, i) => {
      const q = ring[(i + 1) % ring.length];
      const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (len < 6) return;
      const [tx, tz] = [(q[0] - p[0]) / len, (q[1] - p[1]) / len];
      mb.within([-tx, 0, tz, (p[0] + q[0]) / 2, 0, 1, 0, y, -tz, 0, -tx, (p[1] + q[1]) / 2], () => closedDoor(mb, { half: 0.8, height: 2.2, lod: 1 }));
    });
  }
  work.solid('kitchen', ring, y, y + height);
  const at = ring.reduce(([a, b], p) => [a + p[0] / ring.length, b + p[1] / ring.length], [0, 0]);
  work.label({ en: 'Temple kitchen' }, at[0], y + height + 1.5, at[1], 'place', { src: 'published' });
  work.rests('kitchen, outline', yard ? 'osm' : 'derived', yard ? undefined : '1910 plan');
  work.rests('kitchen, height of its parapet 9.1 m above the road', 'derived', 'two photographs of 25 September 2026, +/- 0.3 m; walls and doors modelled');
}

/** Closed lower storey of the pavilions behind the east wall. */
function base(mb, { half, wall, lod }) {
  const profile = lod === 0
    ? [[0.12, 0, 0.6, 0.6], [0.12, 0.4], [0, 0.5, 0.8], [0, wall - 0.5, 1, 0.3], [0.1, wall - 0.42, 0.7, 0.4], [0.1, wall - 0.26, 1, 0.4], [0.22, wall - 0.16, 0.7, 0.4], [0.22, wall, 1, 0.4]]
    : [[0.1, 0, 0.6], [0, 0.5], [0, wall - 0.3], [0.2, wall]];
  const levels = moulded(rect(half - 0.22, half - 0.22), profile);
  skin(mb, WASHED.material, levels, { color: WASHED.color, wear: limeWear('pavilion', { column: lod === 0 ? 1.6 : Infinity }) });
  mb.cap(WASHED.material, [levels.at(-1).ring], wall, { color: WASHED.old, ao: 0.8 });
}

/** Roof on four slim pillars, beside the Lion Gate: a plain pyramid with a small pot. */
function openPavilion(mb, { y, lod }) {
  const [reach, beam, eave, roof, tip] = [2.2, y + 1.95, y + 2.3, y + 4.35, y + 4.75];
  for (const [sx, sz] of lod === 2 ? [] : [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    mb.box(WASHED.material, sx * reach - (sx > 0 ? 0.36 : 0), y, sz * reach - (sz > 0 ? 0.36 : 0), sx * reach + (sx > 0 ? 0 : 0.36), beam, sz * reach + (sz > 0 ? 0 : 0.36), { faces: 'xXzZ', ...WASHED });
  }
  mb.box(WASHED.material, -reach, beam, -reach, reach, eave, reach, { faces: 'xXYzZ', ...WASHED, ao: 0.9 });
  skin(mb, WASHED.material, tapered(rect(2.8, 2.8), [[0.78, eave - 0.1, 0.5], [1, eave - 0.1, 0.7], [1, eave + 0.04, 1, 0.3], [0.05, roof, 1, 0.35]]), { ...WASHED, wear: limeWear('open-pavilion', { column: lod === 0 ? 1.2 : Infinity }) });
  kalasha(mb, WASHED.material, roof - 0.05, tip, 0.2, Math.max(1, lod), WASHED.color);
}

/**
 * The square pavilion further south: a storey with a doorway between broad piers to the east and west and pillars to the north
 * and south, three low tiers with a red line on each edge, a flat round crown.
 */
function loggia(mb, { half, y, lod }) {
  const [a, eave, foot, tip] = [half - 0.5, y + 3.6, y + 5.9, y + 7.4];
  const wear = limeWear('loggia', { column: Infinity });
  if (lod === 2) mb.box(WASHED.material, -a, y, -a, a, eave, a, { faces: 'xXzZ', ...WASHED, ao: 0.9 });
  else {
    const pierProfile = [[0.06, y, 0.6, 0.5], [0.06, y + 0.35, 1, 0.3], [0, y + 0.42, 0.8], [0, eave - 0.55, 1, 0.2], [0.06, eave - 0.48, 0.7], [0.06, eave - 0.2, 1, 0.4], [0, eave - 0.15, 0.6]];
    const pillar = (x0, x1, z0, z1) => skin(mb, WASHED.material, moulded(rect((x1 - x0) / 2, (z1 - z0) / 2, (x0 + x1) / 2, (z0 + z1) / 2), lod ? [pierProfile[0], pierProfile[6]] : pierProfile), { ...WASHED, wear });
    const deep = 0.55;
    for (const sz of [1, -1]) {
      const [z0, z1] = sz > 0 ? [a - deep, a] : [-a, -a + deep];
      for (const sx of [1, -1]) {
        pillar(...(sx > 0 ? [0.62, a] : [-a, -0.62]), z0, z1);
        // Pilasters in pairs on the broad piers.
        if (lod === 0) for (const x of [0.86, 1.26, a - 0.53, a - 0.13]) mb.box(WASHED.material, sx * x - 0.13, y + 0.42, sz > 0 ? a : -a - 0.07, sx * x + 0.13, eave - 0.5, sz > 0 ? a + 0.07 : -a, { faces: sz > 0 ? 'xXyz' : 'xXyZ', ...WASHED });
      }
    }
    for (const sx of [1, -1]) for (const z of [-0.82, 0.82]) pillar(...(sx > 0 ? [a - 0.5, a] : [-a, -a + 0.5]), z - 0.25, z + 0.25);
    mb.box(WASHED.material, -a, eave - 0.3, -a, a, eave, a, { faces: 'xXYzZ', ...WASHED, ao: 0.8 });
  }
  // Three tiers, each a flat edge with a red line above a hollow, and a slope.
  const eaves = half + 0.12;
  const rise = foot - eave;
  const steps = [[1, 0, 0.5], [0.8, 0.5, 0.3], [0.58, 0.8, 0.2]];
  steps.forEach(([s, t, slope], i) => {
    const [y0, next] = [eave + t * rise * 0.92, steps[i + 1]?.[0] ?? 0.4];
    skin(mb, WASHED.material, tapered(rect(eaves, eaves), [[s - (i ? 0.14 : 0.2), y0 - 0.12, 0.4, 0.4], [s, y0, 0.6, 0.3], [s, y0 + 0.2, 1, 0.3], [s - 0.012, y0 + 0.2, 1], [next - 0.1, y0 + 0.2 + slope * rise * 0.72, 0.7, 0.5]]), { ...WASHED, wear });
    if (lod === 0) skin(mb, WASHED.material, tapered(rect(eaves, eaves), [[s - 0.01, y0 + 0.125], [s + 0.012, y0 + 0.14], [s + 0.012, y0 + 0.2], [s - 0.01, y0 + 0.215]]), { color: PAINT.redBand });
  });
  pidhaCrown(mb, { y: foot - 0.1, top: tip, radius: 1.25, lod, ribs: 22, ...WASHED, wear: limeWear('loggia-crown') });
}

/** Small square building with a stepped roof and a closed door, front at local +z. */
export function smallShrine(mb, { half, wall, stacks, lod, color = PAINT.cream, roof = PAINT.limewash }) {
  const body = lod === 0
    ? [[0.12, 0, 0.6, 0.6], [0.12, 0.22], [0.04, 0.27, 0.7, 0.5], [0.04, 0.36], [0.09, 0.4, 0.8], [0.09, 0.52], [0, 0.6, 0.8, 0.2], [0, wall - 0.5, 1, 0.4], [0.07, wall - 0.44, 0.8, 0.4], [0.07, wall - 0.32], [0.02, wall - 0.26, 0.7], [0.02, wall - 0.18, 0.6], [0.2, wall]]
    : [[0.08, 0, 0.6], [0.08, 0.45], [0, 0.55], [0, wall]];
  const wear = limeWear(`shrine-${half}`, { column: lod === 0 ? 1.4 : Infinity });
  skin(mb, 'temple_limewash', moulded(rect(half - 0.12, half - 0.12), body), { color, wear });
  const { y } = pidhaRoof(mb, { ring: rect(half + 0.22, half + 0.22), y: wall, height: half * 1.05, stacks, top: 0.3, lod, color: roof, wear });
  pidhaCrown(mb, { y, top: y + half * 1.15, radius: half * 0.42, lod: Math.max(lod, 1), color: roof, wear });
  if (lod < 2) mb.within([1, 0, 0, 0, 0, 1, 0, 0.02, 0, 0, 1, half - 0.12], () => closedDoor(mb, { half: Math.min(0.55, half * 0.3), height: Math.min(2, wall - 1), lod: Math.max(lod, 1) }));
}
