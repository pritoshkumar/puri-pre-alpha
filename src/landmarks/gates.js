// The four gatehouses in the outer wall. Each is a real passage: open door, floor 35 cm above the ground outside, clear width
// 3.0 m, clear height 4.0 m. Outline mapped; heights and the order of the parts derived from photographs of the Lion Gate, what
// is different at the other gates from photographs of those. Carving modelled; figures of deities are left out.

import { segmentIntersection } from '../shared/polygon.js';
import { guardian, GUARDIANS, guardianSize, roofLion } from './beasts.js';
import { at, CARVED, halfPillar, marks, niche, nineArches, rolls, shrinePilaster, strap, uprightBoss } from './carving.js';
import { GATE_IDS, gateHouse, houseOutline } from './court_plan.js';
import { FORECOURT, GATE, PRECINCT } from './facts.js';
import { buildForecourt } from './forecourt.js';
import { ribbedRoof, slabRoof } from './gate_roof.js';
import { dist, isRing, mix, moulded, pier, rathaRing, rect as rectangle, skin } from './geom.js';
import { GATE_NAMES } from './notices.js';
import { amalaka, BOARD, board, onEdges, PAINT, pidhaCrown, tabs, tintFor, turned } from './ornament.js';
import { limeWear, stoneWear } from './wear.js';

const SIDE = Object.freeze(Object.fromEntries(Object.entries(GATE_IDS).map(([side, id]) => [id, side])));
const STEP = 0.42; // m, depth of the outside step
/** Slab under a guardian. The animals of the Lion Gate stand on the ground; the low slab is modelled. */
const PLINTH = Object.freeze({ halfX: 0.85, halfZ: 1.15, height: 0.35 });
const FRAME = 0.66; // m, width of the door frame
/** The mapped outline is that of the roof seen from above: the walls stand this far inside it. */
const INSET = 0.3;
const EAVE = 0.36; // m by which the eaves stand out from the walls

/**
 * What differs between the gates, after photographs of 2013 to 2026. Of the west gate only the lower half is seen on one.
 * planets: the row of the nine planets. On the lintel of the north gate it is seen; that the great gateways have it on their
 * architraves is published [thesis-gateways], but on no photograph of the other three can it be made out, so it is left out there.
 */
const LOOK = Object.freeze({
  east: Object.freeze({ painted: true, halfPillars: true, planets: false, porch: 'stone' }),
  south: Object.freeze({ painted: true, halfPillars: false, planets: false, porch: 'lime' }),
  north: Object.freeze({ painted: false, halfPillars: false, planets: true, porch: 'stone' }),
  west: Object.freeze({ painted: false, halfPillars: false, planets: false, porch: 'lime' }),
});

/** Weathered khondalite: dark brown-grey, 0.12 to 0.14 times as bright as the limewash next to it on photographs of 2026. */
const STONE = Object.freeze({ material: 'stone_khondalite', color: tintFor('stone_khondalite', 0x5a504b), smooth: tintFor('plaster_stained', 0x554b46) });
const FOOT = Object.freeze({ color: tintFor('stone_khondalite', 0x84776d) });

/** Heights of the parts above the road, metres: read off photographs of the east front (+/- 0.25 m). */
const Y = Object.freeze({
  base: 1.35, // top of the mouldings at the foot
  middle: 3.4, // the band between the two storeys of the walls
  upper: 3.95,
  slab: 5.7, // projecting course under the rounded ones
  rolls: 5.95,
  soffit: 7.92, // from here the wall leans out to the eave
  frame: GATE.doorTop + PRECINCT.passageFloor, // underside of the lintel
  lintel: 5.58, // the great stone above the door
  cornice: 6.12, // lower eave of the porch
  band: 6.8,
  frieze: 7.08, // row of niches
  architrave: 8.05,
});
const STOREYS = [[Y.base, Y.middle], [Y.upper, Y.slab]];

export function buildGate(work) {
  const { landmark, lod, mb } = work;
  const side = SIDE[landmark.id];
  const look = LOOK[side];
  const house = gateHouse(side, landmark.rings?.[0], [landmark.x, landmark.z]);
  const { frame, halfWidth: w, halfLength: l, bodyHalf: b, porchHalf: p } = house;
  const base = work.ground(frame.x, frame.z);
  const h = GATE.passageHalf;
  const floor = PRECINCT.passageFloor;
  const kind = GUARDIANS[side];
  const beast = { x: (p + w) * 0.5, z: b + 0.15 + PLINTH.halfZ, top: PLINTH.height + guardianSize(kind) };
  /** The walls. */
  const walls = { w: w - INSET, l: l - INSET, b: b - INSET, p: p - INSET };

  mb.within(frame.matrix(base), () => {
    if (lod === 2) farWalls(mb, walls);
    else {
      body(mb, walls, lod, `gate-${side}`, wallCrossing(work, house));
      for (const s of [1, -1]) mb.within([s, 0, 0, 0, 0, 1, 0, 0, 0, 0, s, 0], () => porch(mb, walls, lod, `porch-${side}-${s}`, s > 0, look, work.pilot && side === 'east'));
    }
    passage(mb, l, lod === 2 ? walls.l + 0.1 : walls.l, lod, work.pilot && side === 'east');
    roofs(mb, walls, lod, side, look, work.pilot);
    for (const s of [1, -1]) {
      const [x, z] = [s * beast.x, beast.z];
      if (lod === 2) mb.box('stone_khondalite', x - PLINTH.halfX, 0, z - PLINTH.halfZ, x + PLINTH.halfX, PLINTH.height, z + PLINTH.halfZ, { faces: 'xXyz', ...FOOT });
      else {
        const slab = rectangle(PLINTH.halfX - 0.04, PLINTH.halfZ - 0.04, x, z);
        skin(mb, 'stone_khondalite', moulded(slab, [[0.04, 0, 0.5, 0, 1], [0.04, PLINTH.height - 0.05], [0, PLINTH.height]]), FOOT);
        mb.cap('stone_khondalite', [slab], PLINTH.height, FOOT);
      }
      // The two animals are mirror images of each other; of the horses the left one is dark.
      mb.within([s, 0, 0, x, 0, 1, 0, PLINTH.height, 0, 0, 1, z], () => guardian(mb, kind, lod, kind === 'horse' && s < 0 ? { body: 0x4d4c52 } : (work.pilot && side === 'east' && lod === 0 ? { frontManeTrial: true } : {})));
    }
    // Threshold and the step in front of it.
    mb.quad('stone_khondalite', [-p, floor, l], [p, floor, l], [p, floor, walls.l], [-p, floor, walls.l], FOOT);
    mb.quad('stone_khondalite', [-p, 0.2, l], [p, 0.2, l], [p, floor, l], [-p, floor, l], FOOT);
    mb.box('stone_khondalite', -p, 0, l, p, 0.2, l + STEP, { faces: 'xXyz', ...FOOT });
    for (const s of [1, -1]) mb.box('stone_khondalite', s > 0 ? p - 0.01 : -p, 0, walls.l, s > 0 ? p : -p + 0.01, floor, l, { faces: s > 0 ? 'x' : 'X', ...FOOT });
  });

  // Solids: a mass on either side of the way, one above it, the floor and the step in front.
  for (const s of [1, -1]) {
    const half = [[h, -l], [p, -l], [p, -b], [w, -b], [w, b], [p, b], [p, l], [h, l]].map(([x, z]) => [s * x, z]);
    work.solid(s > 0 ? 'jamb-right' : 'jamb-left', half, base, base + GATE.eave, frame);
    work.solid('guardian', rectangle(PLINTH.halfX, PLINTH.halfZ, s * beast.x, beast.z), base, base + beast.top, frame);
  }
  work.solid('lintel', rectangle(h, l), base + GATE.doorTop + floor, base + GATE.eave, frame);
  work.solid('passage', rectangle(h + 0.1, l), base, base + floor, frame);
  work.solid('step', rectangle(p, STEP / 2, 0, l + STEP / 2), base, base + 0.2, frame);

  // Notice beside the way in; at the Lion Gate against the flank of the building on the left, where the visitor passes it, out of the view of
  // the gate from the street.
  const south = FORECOURT.houses[1];
  const stand = side === 'east' ? frame.at(south.to + BOARD.depth + 0.12, south.front - 0.35 - BOARD.width / 2, Math.PI / 2) : frame.at(-(w + 0.4 + BOARD.width / 2), l - 0.4);
  const ground = work.ground(stand.x, stand.z);
  mb.within(stand.matrix(ground), () => board(mb, lod));
  work.solid('notice-board', rectangle(BOARD.width / 2, BOARD.depth / 2 + 0.05, 0, -BOARD.depth / 2 - 0.05), ground, ground + BOARD.foot + BOARD.height, stand);
  work.notice('outerGate', stand.x, ground + BOARD.foot + BOARD.height / 2, stand.z, stand.yaw);

  if (side === 'east') buildForecourt(work);

  const [lx, lz] = frame.out([0, l]);
  work.label(GATE_NAMES[side], lx, base + 7, lz, 'gate', { src: 'published' });
  work.rests('gatehouse, outline', house.src, house.src === 'osm' ? undefined : 'no outline given: mean of the four mapped gatehouses');
  work.rests('eave 8.4 m, porch 13.7 m, finial 20.0 m', 'derived', 'photographs of the east gate; the other three are assumed equal');
  work.rests('order of the parts: frieze of seven niches, two cornices, great lintel stone, nested door frame, walls in two storeys', 'derived', 'photographs of the east, south and north gate, 2013 to 2024; the west gate is assumed alike');
  if (look.planets) work.rests('row of the nine planets', 'published', 'on the lintel, as on a photograph of 2013; plain bosses instead of the figures');
  work.rests('passage 3.0 m wide, 4.0 m high, floor and step', 'derived', 'width 2.6 m (photographs) to 3.1 m (1910 plan); floor and step are modelled, the steps in front of the south gate are left out');
  if (work.pilot && side === 'east' && lod !== 2) work.rests('covered passage reflected daylight trial', 'modelled', 'same original stone reflectance, rectangular portal-derived falloff; no survey of interior light. Original inner visual screen retained and access unchanged');
  else work.rests('darkness behind the door', 'modelled', 'from 1.5 m behind the door on the way through is nearly black, and a dark screen across its inner end hides steps and court from the street: nothing behind a gate line is on show. One can walk through it');
  if (work.pilot && side === 'east' && lod !== 2) work.rests('outer painted jamb band shallow relief trial', 'modelled', 'layered carved bands documented; exact modern relief thickness and motif not measured; original foliage-scroll alternate inspired by visible historic Puri painted bands and Mukteswara ornament grammar, old palette/band extent retained; modern pattern unverified');
  work.rests('carving, plain bosses, guardians, notice', 'modelled', 'the door guardians, the figures of the frieze and the riders of the south gate are not shown');
}

/** Local z at which the face of the outer wall meets the right and the left flank of the gatehouse. */
function wallCrossing(work, { frame, halfWidth: w }) {
  const ring = work.find('jagannath-precinct')?.rings?.[0];
  return [1, -1].map((s) => {
    if (!isRing(ring)) return 3;
    const [a, b] = [frame.out([s * w, -20]), frame.out([s * w, 20])];
    const hits = ring.map((p, i) => segmentIntersection(a, b, p, ring[(i + 1) % ring.length])).filter(Boolean);
    return hits.length ? -20 + 40 * Math.min(...hits.map((c) => c.t)) : 3;
  });
}

const mirror = (line) => line.map(([x, z]) => [-x, z]).reverse();

/** Profile of the walls of the house: foot, two storeys, rounded courses, and the slope that carries the eave. */
function wallProfile(lod) {
  if (lod) {
    return [
      [0.22, 0, 0.45, 0.6, 3], [0.22, 0.42, 0.9, 0.3], [0.1, 0.55, 0.5], [0.18, 1.2, 1, 0.3], [0, Y.base, 0.65, 0.2, 2, 6], [0, Y.middle, 0.8, 0.6],
      [0.14, Y.middle + 0.05, 0.5, 0.3], [0.14, Y.upper - 0.05, 1, 0.3], [0, Y.upper, 0.65, 0.2, 7, 5], [0, Y.slab, 0.7, 0.7],
      [0.16, Y.slab + 0.05, 0.5, 0.4], [0.1, Y.rolls, 0.75], ...rolls(Y.rolls, Y.soffit, 4, 0.13), [EAVE, GATE.eave, 0.3],
    ];
  }
  const m = Y.middle;
  return [
    [0.22, 0, 0.45, 0.6, 3], [0.22, 0.42, 0.9, 0.3], [0.12, 0.5, 0.75], [0.12, 0.57, 0.5], [0.2, 0.63, 0.7, 0.2, 5], [0.21, 0.82, 1, 0.4], [0.1, 0.93, 0.8], [0.1, 0.99, 0.5], [0.16, 1.05, 0.7, 0.2, 7], [0.16, 1.22, 1, 0.4], [0.04, 1.31, 0.8],
    [0, Y.base, 0.65, 0.2, 2, 6], [0, m, 0.8, 0.6],
    [0.12, m + 0.03, 0.45, 0.3, 0], [0.14, m + 0.13, 1, 0.4], [0.05, m + 0.2, 0.7], [0.16, m + 0.27, 0.5, 0.3, 4], [0.17, m + 0.38, 1, 0.4], [0.07, m + 0.45, 0.6], [0.09, Y.upper - 0.03, 1, 0.4],
    [0, Y.upper, 0.65, 0.2, 7, 5], [0, Y.slab, 0.7, 0.7],
    [0.16, Y.slab + 0.03, 0.4, 0.3], [0.18, Y.slab + 0.15, 1, 0.4], [0.05, Y.rolls - 0.03, 0.75],
    ...rolls(Y.rolls, Y.soffit - 0.04, 8, 0.12), [0.03, Y.soffit, 0.4, 0.3], [EAVE, GATE.eave, 0.28],
  ];
}

/**
 * Walls beside the porches, with projections that run from the foot to the eave and carry the shrines. The outer wall cuts the
 * flanks in two; on the inside the floor of the court hides their lower storey.
 */
function body(mb, { w, b, p }, lod, key, [zRight, zLeft]) {
  const wear = stoneWear(key, { column: lod === 0 ? 1.05 : 3 });
  const look = { closed: false, color: STONE.color, wear };
  const rear = { ...look, wear: stoneWear(key, { column: 3 }) }; // the side of the court, which is seen by few
  const full = wallProfile(lod);
  const above = full.filter(([, y]) => y >= Y.upper);
  const overWall = full.filter(([, y]) => y >= Y.slab);
  const below = full.filter(([, y]) => y <= Y.upper);
  for (const s of [1, -1]) {
    const zWall = s > 0 ? zRight : zLeft;
    const line = (points) => (s > 0 ? points : mirror(points));
    const front = line([[w, zWall - 0.2], [w, b], [p, b]]);
    const back = line([[p, -b], [w, -b], [w, zWall - PRECINCT.wallThickness + 0.2]]);
    // The skins reach a little behind the walls of the porches, which stand back at the frieze.
    const q = p - 0.25;
    skin(mb, STONE.material, moulded(line([[w, zWall - 0.2], [w, b], [q, b]]), full, { closed: false }), look);
    skin(mb, STONE.material, moulded(line([[q, -b], [w, -b], [w, zWall - PRECINCT.wallThickness + 0.2]]), above, { closed: false }), rear);
    // Round the corner as far as one sees it from the foot of the stairs, where the floor of the court has not begun.
    skin(mb, STONE.material, moulded(line([[p, -b], [w, -b], [w, -b + 1.6]]), below, { closed: false }), rear);
    // Between the two, above the walk on the outer wall.
    skin(mb, STONE.material, moulded(line([[w, zWall - PRECINCT.wallThickness + 0.2], [w, zWall - 0.2]]), overWall, { closed: false }), look);
    for (const [walls, outside] of [[front, true], [back, false]]) {
      onEdges(mb, walls, 0, false, (half, i) => {
        const [c, d] = [walls[i], walls[i + 1]];
        if (Math.abs(c[0] - d[0]) > Math.abs(c[1] - d[1])) bay({ mb, lod, look, wear, full }, half, outside ? s : -s, outside);
        else flank({ mb, lod, look, wear, full, above }, half, outside);
      });
    }
  }
}

/** Projection of the wall from the foot, or from the floor of the court, to the eave. */
function projection({ mb, lod, look, full, above }, x, half, whole = true) {
  skin(mb, STONE.material, moulded(pier(half, 0.13, x), (whole ? full : above).slice(0, -1), { closed: false }), look);
  if (lod) return;
  strap(mb, STONE, { x, y0: Y.rolls, y1: Y.soffit - 0.04, out: 0.3, notches: 4 });
  if (whole) strap(mb, STONE, { x, y0: Y.middle + 0.02, y1: Y.upper - 0.04, out: 0.33 });
}

/** Shrine on a projection and the niche beside it. At a distance the niche is a dark field. */
function storey({ mb, lod, wear }, i, x, half, nicheAt, figure) {
  const [y0, y1] = STOREYS[i];
  if (lod) return mb.quad(CARVED, [nicheAt - 0.27, y0 + 0.2, 0.02], [nicheAt + 0.27, y0 + 0.2, 0.02], [nicheAt + 0.27, y1 - 0.2, 0.02], [nicheAt - 0.27, y1 - 0.2, 0.02], { color: STONE.smooth, ao: 0.45 });
  mb.within(at(0, 0, 0.13), () => shrinePilaster(mb, { x, y0, y1, half, out: 0.12, stone: STONE, wear, under: i > 0 }));
  return niche(mb, { x: nicheAt, y0: y0 + 0.16, y1: y1 - 0.2, half: 0.26, stone: STONE, figure, under: i > 0 });
}

/** Wall beside a porch: a projection near the corner of the house (towards positive x if corner is 1), a niche, a slim pier next to the porch. */
function bay(g, half, corner, outside) {
  const x = corner * (half - 0.72);
  projection(g, x, 0.55);
  for (const k of [0, 1]) {
    storey(g, k, x, 0.36, -corner * (half - 1.02), outside);
    if (g.lod === 0) slimPier(g.mb, -corner * (half - 0.36), STOREYS[k], g.look);
  }
}

/** Part of a long side of the house. */
function flank(g, half, outside) {
  const n = Math.floor((2 * half + 0.1) / 2.1);
  for (let k = 0; k < n; k++) {
    const x = -half + ((k + 0.5) * 2 * half) / n;
    projection(g, x - 0.5, 0.52, outside);
    for (const j of outside ? [0, 1] : [1]) storey(g, j, x - 0.5, 0.36, x + 0.55, outside && k % 2 === 0);
  }
}

const slimPier = (mb, x, [y0, y1], look) =>
  skin(mb, STONE.material, moulded(pier(0.17, 0.1, x), [[-0.09, y0, 0.4], [0.05, y0, 0.6, 0.2], [0.05, y0 + 0.16], [0, y0 + 0.2, 0.8, 0.2, 1, 4], [0, y1 - 0.2, 0.8, 0.5], [0.06, y1 - 0.15, 0.5], [0.06, y1 - 0.02, 1, 0.3]], { closed: false }), look);

/** Front of a porch, seen from its +z side: ashlar walls, door frame, lintel stone, lower cornice, frieze of niches. */
function porch(mb, { l, b, p }, lod, key, outside, style, jambTrial=false) {
  const wear = stoneWear(key, { column: lod === 0 && outside ? 0.95 : 3 });
  const look = { closed: false, color: STONE.color, wear };
  const jamb = GATE.passageHalf + FRAME - 0.04; // the frame covers the wall beside the opening
  const inner = Y.frame + FRAME - 0.04;
  const foot = [[0.1, 0, 0.5, 0.5, 3], [0.1, 0.42, 0.9, 0.3], [0.02, 0.5, 0.7], [0, 0.52, 0.8, 0.3, 0, 13], [0, inner, 0.85, 0.35]];
  const side = [[p, b], [p, l], [jamb, l]];
  for (const line of [side, mirror(side)]) skin(mb, STONE.material, moulded(line, foot, { closed: false }), look);

  const all = [[p, b], [p, l], [-p, l], [-p, b]];
  const c = Y.cornice;
  const upper = lod === 0
    ? [
      [0, inner, 0.85, 0.35, 5, 2], [0, c, 0.6, 0.6], [0.09, c + 0.02, 0.45, 0.4], [0.1, c + 0.1, 0.7, 0.4], [0.36, c + 0.17, 0.4, 0.4, 1], [0.38, c + 0.37, 1, 0.5], [0.38, c + 0.37, 1, 0], [0.08, c + 0.57, 0.8, 0.1],
      [0, c + 0.58, 0.5], [0, Y.band - 0.03, 0.4], [0.1, Y.band, 0.5, 0.3, 6], [0.1, Y.frieze - 0.04, 1, 0.3], [-0.2, Y.frieze, 0.5, 0.3], [-0.2, Y.architrave, 0.3, 0.3], [0.04, Y.architrave, 0.4, 0.3, 0], [0.04, Y.architrave + 0.1, 0.8, 0.3], [EAVE, GATE.eave, 0.28],
    ]
    : [[0, inner, 0.85, 0.35, 5, 2], [0, c, 0.6, 0.6], [0.38, c + 0.17, 0.45, 0.4], [0.38, c + 0.37, 1, 0.3], [0.05, Y.band, 0.7, 0.1], [0.05, Y.frieze, 1, 0.3], [-0.2, Y.frieze, 0.5, 0.3], [-0.2, Y.architrave, 0.3, 0.3], [EAVE, GATE.eave, 0.28]];
  skin(mb, STONE.material, moulded(all, upper, { closed: false }), look);
  doorFrame(mb, l, lod, outside, style, jambTrial);
  if (outside && style.halfPillars) for (const s of [1, -1]) mb.within(at(s * (p - 0.38), PRECINCT.passageFloor, l), () => halfPillar(mb, lod, { height: 3.95, r: 0.33, latticeTrial: jambTrial }));
  else {
    // Plain square piers on a moulded base.
    for (const s of [1, -1]) skin(mb, STONE.material, moulded(pier(0.36, 0.14, s * (p - 0.42), l), [[0.1, 0, 0.5, 0.4], [0.1, 1.05, 1, 0.2, 4], [0.14, 1.08, 0.6], [0.14, 1.22, 1, 0.3], [0, 1.3, 0.8, 0.2, 1, 11], [0, Y.lintel, 0.7, 0.5]], { closed: false }), look);
  }

  // The great lintel: one stone, whose slanting beds show.
  const slant = ([x, y]) => [x * 0.36 - y * 0.93, x * 0.93 + y * 0.36];
  const [half, y0] = [Math.min(p - 0.06, 2.85), Y.lintel];
  const corners = [[-half, y0], [half, y0], [half, c], [-half, c]];
  mb.face(CARVED, corners.map(([x, y]) => [x, y, l + 0.15]), { color: tintFor(CARVED, 0x70655f), uv: corners.map(slant), aos: [0.95, 0.95, 0.6, 0.6] });
  mb.box(CARVED, -half, y0, l, half, c, l + 0.15, { faces: 'xXY', color: STONE.smooth, ao: 0.7 });
  if (lod) {
    for (let k = -3; k <= 3; k++) {
      const x = k * 0.55;
      mb.quad(CARVED, [x - 0.2, Y.frieze, l - 0.17], [x + 0.2, Y.frieze, l - 0.17], [x + 0.2, Y.architrave, l - 0.17], [x - 0.2, Y.architrave, l - 0.17], { color: style.halfPillars ? 0x3f5f84 : STONE.smooth, ao: 0.6 });
    }
    return;
  }
  if (outside && style.planets) mb.within(at(0, 0, l + 0.15), () => nineArches(mb, { half: half - 0.1, y0: y0 + 0.02, y1: c - 0.03, color: STONE.smooth }));
  tabs(mb, STONE.material, moulded(all, [[0.38, 0]], { closed: false })[0].ring, { y0: c + 0.18, y1: c + 0.37, rise: 0.13, width: 0.26, pitch: 1.0, depth: 0.3, closed: false, color: STONE.color });
  carvedEdge(mb, all, [0.13, Y.band + 0.02, Y.frieze - 0.06], 'arches');
  frieze(mb, { l, b, p }, wear, outside, style.halfPillars);
}

/** Band of ornament along an outline. */
const carvedEdge = (mb, line, [out, y0, y1], band) => skin(mb, 'stone_carved', moulded(line, [[out, y0, 0.8, 0.2, band], [out, y1, 1]], { closed: false }), { closed: false, color: tintFor('stone_carved', 0x6a5f5a) });

/** Door frame, from the opening outwards: [width, how far it stands out, paint, paint of its pattern, pattern]. Photographs of 2026. */
const BANDS = Object.freeze([
  [0.083, 0.05, 0x3f7d63, 0xe4e6dc, 'dots'],
  [0.114, 0.08, 0xc79a45, 0x9a3a30, 'checks'],
  [0.114, 0.11, 0xb8557f, 0xe8c8d4, 'dashes'],
  [0.175, 0.14, 0x4f72ad, 0xe4e0d2, 'flowers'],
  [0.174, 0.17, 0x7a4038, 0xb4674c, 'lozenges'],
]);
const CORNICE = Object.freeze({ paint: 0xd48eaf, pattern: 0xa84a74, height: 0.17, reach: 0.24 });

/** Door frame in five thin nested bands that step back towards the opening, a strip over the opening, a straight cornice on top. */
function doorFrame(mb, l, lod, outside, { painted }, jambTrial=false) {
  const [h, y0, top] = [GATE.passageHalf, PRECINCT.passageFloor, Y.frame];
  const material = painted ? 'plaster' : CARVED;
  let from = 0;
  for (const [width, out, paint, pattern, form] of BANDS) {
    const [to, z] = [from + width, l + out];
    const color = painted ? paint : STONE.smooth;
    const [a, b, up, over] = [h + from, h + to, top + from, top + to];
    // The step down to the next band, on the side of the opening.
    mb.quad(material, [a, y0, l], [a, y0, z], [a, up, z], [a, up, l], { color, ao: 0.75 });
    mb.quad(material, [-a, y0, z], [-a, y0, l], [-a, up, l], [-a, up, z], { color, ao: 0.75 });
    mb.quad(material, [-a, up, l], [a, up, l], [a, up, z], [-a, up, z], { color, ao: 0.6 });
    // Mitred at the corners.
    mb.quad(material, [a, y0, z], [b, y0, z], [b, over, z], [a, up, z], { color });
    mb.quad(material, [-b, y0, z], [-a, y0, z], [-a, up, z], [-b, over, z], { color });
    mb.quad(material, [-a, up, z], [a, up, z], [b, over, z], [-b, over, z], { color });
    if (painted && outside && (lod === 0 || (jambTrial && lod === 1 && form === 'lozenges'))) {
      const m = (from + to) / 2;
      const run = [[h + m, y0 + 0.05], [h + m, top + m], [-h - m, top + m], [-h - m, y0 + 0.05]];
      if(jambTrial && form === 'lozenges') carvedJambLozenges(mb, run, z, width, pattern, lod);
      else marks(mb, run, z + 0.003, { form, width, color: pattern });
    }
    from = to;
  }
  mb.box(material, -h - FRAME, y0, l, h + FRAME, top + FRAME, l + BANDS.at(-1)[1], { faces: 'xXy', color: painted ? BANDS.at(-1)[2] : STONE.smooth });
  // The strip over the opening, and the cornice that lies on the frame, wider than it.
  const strip = { faces: 'YzZ', color: painted ? 0xa85c3a : STONE.smooth, ao: 0.8 };
  mb.box(material, -h, top - 0.2, l - 0.32, h, top, l - 0.02, strip);
  const [b0, b1, reach] = [top + FRAME, top + FRAME + CORNICE.height, h + FRAME + CORNICE.reach];
  mb.box(material, -reach, b0, l, reach, b1, l + 0.27, { faces: 'xXyYz', color: painted ? CORNICE.paint : STONE.smooth });
  if (lod || !outside || !painted) return;
  marks(mb, [[-h + 0.05, top - 0.1], [h - 0.05, top - 0.1]], l - 0.017, { form: 'lozenges', width: 0.17, color: 0xe0ab6c });
  marks(mb, [[-reach + 0.04, (b0 + b1) / 2], [reach - 0.04, (b0 + b1) / 2]], l + 0.273, { form: 'dots', width: 0.17, color: CORNICE.pattern });
}

/** Singhadwara outer painted jamb band: retain existing 2026-derived palette and outer band envelope; original scroll alternate.
 * Published architecture describes carved dark stone beneath paint; 1892/2013 views show layered
 * ornamental bands, but exact present relief thickness/motif unmeasured. Original bounded relief interpretation.
 * All relief is outside opening, within existing separately projected cornice envelope. No access change. */
function carvedJambLozenges(mb, run, z, width, color, lod) {
  for(let i=0;i+1<run.length;i++){
    const [[ax,ay],[bx,by]]= [run[i],run[i+1]],len=Math.hypot(bx-ax,by-ay),dx=(bx-ax)/len,dy=(by-ay)/len;
    const inset=.065, count=Math.max(1,Math.floor((len-2*inset)/(.98*width))), pitch=(len-2*inset)/count;
    const put=(t,v,h)=>[ax+dx*t-dy*v,ay+dy*t+dx*v,z+h];
    // Locally carved stone stem cross-section; thickness held within old cornice depth. Original geometrical curves, no photo projection.
    const stem=(path,r,height)=>{
      for(let j=0;j+1<path.length;j++){
        if(lod){
          const [p,q]=[path[j],path[j+1]],d=Math.hypot(q[0]-p[0],q[1]-p[1]);if(d<.001)continue;
          const [u,v]=[(q[0]-p[0])/d,(q[1]-p[1])/d],r2=Math.min(r,d*.18),gap=Math.min(.001,d*.10);
          const a=put(p[0]+u*gap+v*r2,p[1]+v*gap-u*r2,.003),b=put(q[0]-u*gap+v*r2,q[1]-v*gap-u*r2,.003),c=put(q[0]-u*gap-v*r2,q[1]-v*gap+u*r2,.003),d0=put(p[0]+u*gap-v*r2,p[1]+v*gap+u*r2,.003);
          mb.quad('plaster',a,b,c,d0,{color});continue;
        }
        const tang=k=>{const p=path[Math.max(k-1,0)],q=path[Math.min(path.length-1,k+1)],d=Math.hypot(q[0]-p[0],q[1]-p[1])||1;return [-(q[1]-p[1])/d,(q[0]-p[0])/d]};
        const ring=k=>{const p=path[k],n=tang(k);return [[-1,.002],[0,height],[1,.002]].map(([d,h])=>put(p[0]+n[0]*r*d,p[1]+n[1]*r*d,h));};
        const [p,q]=[ring(j),ring(j+1)];for(let k=0;k<p.length-1;k++)mb.quad('plaster',p[k],q[k],q[k+1],p[k+1],{color});
      }
    };
    // Leaf relief: tapered oval, ridge rather than spherical bolted ornaments.
    const leaf=(cx,cy,sign)=>{
      const v=.021*sign, u=.026, pts=[[cx-u,cy],[cx-.003,cy-v],[cx+u,cy],[cx+.003,cy+v]],tip=put(cx,cy,.014);
      if(sign<0)pts.reverse();for(let j=0;j<4;j++)mb.tri('plaster',put(...pts[j],.002),put(...pts[(j+1)%4],.002),tip,{color});
    };
    // Continuously wavy creeper and alternating curled offshoots. Exact historic placement not asserted.
    const n=count*(lod?3:8), wave=Array.from({length:n+1},(_,j)=>[inset+j/n*(len-2*inset),.019*Math.sin(j/n*count*2*Math.PI)]);
    stem(wave,.0045,.012);
    for(let k=0;k<count;k++){
      const mid=inset+(k+.5)*pitch;
      for(const sign of [1,-1]){
        const cx=mid+sign*.030,cy=sign*.036,seg=lod?3:9,curve=Array.from({length:seg+1},(_,j)=>{const t=j/seg,ang=sign*(-Math.PI*.6+t*2*Math.PI*1.02),r=.030*(1-.75*t);return [cx+r*Math.cos(ang),cy+r*Math.sin(ang)]});
        stem([[mid+sign*.004,0],...curve],.0043,.015);
      }
      if(!lod){leaf(mid+.015,-.047,-1);leaf(mid-.015,.047,1);}
    }
  }
}

/** The row of niches under the eave of a porch: plain upright bosses on both sides, in the middle a cloth or, where nothing is painted, a round boss. */
function frieze(mb, { l, b, p }, wear, outside, painted) {
  const [y0, y1] = [Y.frieze, Y.architrave];
  const back = l - 0.2;
  const look = { closed: false, color: STONE.color, wear };
  const post = (half, x, z, depth) => skin(mb, STONE.material, moulded(pier(half, depth, x, z), [[0, y0, 0.7, 0.3, 2, 3], [0, y1, 0.6, 0.5]], { closed: false }), look);
  const outer = Math.min(2.2, p - 0.6);
  for (const s of [1, -1]) {
    // Broad blocks at the corners, square posts between the niches.
    post((p - outer) / 2, (s * (p + outer)) / 2, back, 0.2);
    for (const x of [0.25, 0.47, 0.705, 0.94]) post(0.065, s * x * outer, back, 0.17);
    // Along the sides of the porch posts only; their +z points to the side.
    const n = Math.max(2, Math.round((l - b) / 0.95));
    mb.within([0, 0, s, s * (p - 0.2), 0, 1, 0, 0, -s, 0, 0, 0], () => {
      for (let k = 0; k < n; k++) post(0.17, -s * (l - 0.2 - (k * (l - b - 0.5)) / (n - 1)), 0, 0.2);
    });
  }
  const colour = outside && painted;
  const shade = colour ? 0x34507a : STONE.smooth;
  const ground = (x, half) => mb.quad(CARVED, [x - half, y0, back + 0.01], [x + half, y0, back + 0.01], [x + half, y1, back + 0.01], [x - half, y1, back + 0.01], { color: shade, aos: [0.75, 0.75, 0.5, 0.5] });
  const stone = tintFor(CARVED, 0x7d7169);
  for (const s of [1, -1]) {
    [0.36, 0.588, 0.823].forEach((x, i) => {
      ground(s * x * outer, 0.18);
      const [upper, lower] = colour ? NICHES[(i + (s > 0 ? 0 : 1)) % NICHES.length] : [stone, stone];
      if (outside) mb.within(at(s * x * outer, y0 + 0.02, back + 0.01), () => uprightBoss(mb, { height: y1 - y0 - 0.1, half: 0.115, upper, lower, material: colour ? 'plaster' : CARVED }));
    });
  }
  ground(0, 0.23 * outer);
  // What is really in the middle is not modelled: at the Lion Gate the cloth in front of it, elsewhere a boss as plain as the rest.
  if (colour) return void mb.within(at(0, 0, back + 0.01), () => swag(mb, 0.23 * outer, y0, y1));
  mb.within([1, 0, 0, 0, 0, 0, -1, y0 + 0.46, 0, 1, 0, back + 0.01], () => {
    const disc = (rows) => turned(mb, CARVED, rows.map(([s, y, ao = 1]) => [s * 0.38, y, ao]), { segments: 20, color: stone });
    disc([[1, 0, 0.6], [1, 0.12]]);
    disc([[1, 0.12, 1, 0, true], [0.72, 0.14]]);
    disc([[0.72, 0.14], [0.4, 0.165], [0, 0.175]]);
  });
}

const CLOTH = Object.freeze({ red: 0x9c2f33, fold: 0xe0d6ce, frame: 0xb98a42 });
/** Red cloth with white folds that hangs in an arc between the upper corners of a framed niche, a loose end down on either side. */
function swag(mb, half, y0, y1) {
  const [w, d] = [0.05, 0.19]; // the frame stands as far out as the posts beside it
  const frame = { color: CLOTH.frame };
  for (const s of [1, -1]) mb.box('plaster', s > 0 ? half - w : -half, y0, 0, s > 0 ? half : -half + w, y1, d, { faces: 'xXz', ...frame });
  mb.box('plaster', -half + w, y0, 0, half - w, y0 + w, d, { faces: 'yz', ...frame });
  mb.box('plaster', -half + w, y1 - w, 0, half - w, y1, d, { faces: 'Yz', ...frame });
  const [a, top] = [half - w - 0.02, y1 - w - 0.03];
  /** Upper and lower edge of the cloth at a share of its half width. */
  const edges = (u) => [top - 0.12 * (1 - u * u), top - 0.16 - 0.44 * (1 - u * u)];
  // Five narrow white folds stand out, the broad red parts between them fall back.
  const [folds, white] = [[-0.68, -0.34, 0, 0.34, 0.68], 0.055];
  const cuts = [[-1, 0.13], ...folds.flatMap((u, i) => [[u - white, 0.17], [u + white, 0.17], ...(i < 4 ? [[u + 0.17, 0.12]] : [])]), [1, 0.13]];
  for (let i = 0; i + 1 < cuts.length; i++) {
    const [[u, z], [v, zv]] = [cuts[i], cuts[i + 1]];
    const [[t0, b0], [t1, b1]] = [edges(u), edges(v)];
    mb.quad('plaster', [u * a, b0, z], [v * a, b1, zv], [v * a, t1, zv - 0.03], [u * a, t0, z - 0.03], { color: z === zv ? CLOTH.fold : CLOTH.red, aos: [1, 1, 0.8, 0.8] });
  }
  for (const s of [1, -1]) {
    const [x0, x1] = s > 0 ? [a - 0.13, a] : [-a, 0.13 - a];
    mb.quad('plaster', [x0, top - 0.55, 0.18], [x1, top - 0.62, 0.17], [x1, top, 0.15], [x0, top, 0.16], { color: CLOTH.red });
    mb.quad('plaster', [x0, top - 0.62, 0.183], [x1, top - 0.69, 0.173], [x1, top - 0.62, 0.17], [x0, top - 0.55, 0.18], { color: CLOTH.fold });
  }
}
/** Paint of the small upright shapes: upper and lower part. Judged from photographs of 2026. */
const NICHES = Object.freeze([[0xb87a70, 0x9c7f42], [0x5f7f9c, 0xa88546], [0x5a8a68, 0xa8695f]]);

/** Walls of the farthest level: outline, the lower cornice, the shadow under the eave. */
function farWalls(mb, { w, l, b, p }) {
  const h = GATE.passageHalf;
  const right = [[h, -l], [p, -l], [p, -b], [w, -b], [w, b], [p, b], [p, l], [h, l]];
  const outline = houseOutline({ halfWidth: w, halfLength: l, bodyHalf: b, porchHalf: p });
  const look = { color: STONE.color };
  for (const line of [right, mirror(right)]) skin(mb, STONE.material, moulded(line, [[0.1, 0, 0.5], [0.1, Y.frame]], { closed: false }), { closed: false, ...look });
  mb.cap(STONE.material, [rectangle(p + EAVE, (l - b + EAVE) / 2 + 0.3, 0, -(l + b + EAVE) / 2 + 0.3)], GATE.eave, look); // the porch on the far side has no roof
  skin(mb, STONE.material, moulded(outline, [[0.1, Y.frame], [0.05, Y.cornice], [0.22, Y.cornice + 0.2, 0.6], [0.05, Y.band, 0.9], [0.05, Y.soffit, 0.7], [EAVE, GATE.eave, 0.3]]), look);
}

/** From here on, metres behind the door, the way through is as good as black. */
export const DAYLIGHT = 1.5;
/** A dark screen hangs this far, in metres, from the inner end of the walls. */
const SCREEN = 0.4;
/** Paint of what lies in the dark, so deep that not even the morning sun on the floor brings anything out. */
const BLACK = Object.freeze({ wall: tintFor('stone_khondalite', 0x2b2725), floor: tintFor('stone_paving', 0x2e2a27) });

/**
 * The way through: from the threshold in front (z = ends) between the walls (z = walls) to the one at the back. Walking through is
 * possible, but what lies behind a gate is not on show: from 1.5 m behind the door on walls, ceiling and floor are nearly black, and
 * across the inner end hangs a dark screen that is seen only from the street side. From the court one looks out through it.
 */
/** Local diffuse visibility proxy for the existing covered passage. Solid angle of each rectangular exterior portal
 * from a notional center point (half-width and half-height of existing doorway). A small reflected-stone allowance,
 * attenuated by aperture, estimates multiple bounce energy; this is MODELLED daylight, not measured photometry.
 * Never affects local sunlight rays, shader, exterior tint, other gates, or far geometry. The dark screen and the inward faces of the
 * open leaves take the bounded shares of it below: only their baked visibility, neither their place nor that the screen is opaque.
 * The existing sky/town/SSAO/cover pipeline still darkens it. */
export function passageVisibility(z, walls) {
  const hw=GATE.passageHalf, hh=GATE.doorTop * 0.5;
  const portal=d=>2/Math.PI * Math.atan2(hw*hh, Math.max(d,0.001)*Math.sqrt(d*d+hw*hw+hh*hh));
  const aperture=Math.min(1, portal(Math.abs(walls-z))+portal(Math.abs(walls+z)));
  return 0.10 + 0.70 * Math.sqrt(aperture);
}
/** MODELLED shares of passageVisibility() in the trial. The screen gets no more than the darkest wall of the passage, the leaves half of the stone behind them. */
const TRIAL_SHARE = Object.freeze({ screen: 0.35, leaf: 0.5 });
function passage(mb, ends, walls, lod, trial=false) {
  const h = GATE.passageHalf;
  const y0 = PRECINCT.passageFloor;
  const y1 = GATE.soffit;
  const [dusk, screen] = [walls - DAYLIGHT, SCREEN - walls];
  const local=trial && lod!==2;
  // [from, to, visibility at both, dark]
  const parts = lod === 2 ? [[-walls, walls, 0.03, 0.1, true]] : [[-walls, screen, 0.8, 0.35, false], [screen, 0, 0.03, 0.03, true], [0, dusk, 0.03, 0.09, true], [dusk, walls, 0.16, 0.8, false]];
  for (const [z0, z1, oldA0, oldA1, dark] of parts) {
    // Same material as the existing exposed part, local aperture visibility instead of black paint and extreme baked AO.
    const a0=local ? passageVisibility(z0,walls) : oldA0;
    const a1=local ? passageVisibility(z1,walls) : oldA1;
    const wall = { color: !local && dark ? BLACK.wall : tintFor('stone_khondalite', 0x5c524d) };
    mb.quad('stone_khondalite', [h, y0, z0], [h, y0, z1], [h, y1, z1], [h, y1, z0], { ...wall, aos: [a0, a1, a1, a0], uvOrigin: [z0, y0] });
    mb.quad('stone_khondalite', [-h, y0, z1], [-h, y0, z0], [-h, y1, z0], [-h, y1, z1], { ...wall, aos: [a1, a0, a0, a1], uvOrigin: [-z1, y0] });
    mb.quad('stone_khondalite', [-h, y1, z0], [h, y1, z0], [h, y1, z1], [-h, y1, z1], { ...wall, aos: [a0, a0, a1, a1].map((a) => a * 0.75), uvOrigin: [-h, z0] });
    mb.quad('stone_paving', [-h, y0, z1], [h, y0, z1], [h, y0, z0], [-h, y0, z0], { color: !local && dark ? BLACK.floor : 0xc9c2bc, aos: [a1, a1, a0, a0], uvOrigin: [-h, -z1] });
  }
  // It reaches a little into walls, floor and ceiling, so that no daylight shows along its edges.
  const [e, low, high] = [h + 0.12, y0 - 0.12, y1 + 0.12];
  mb.quad('interior_dark', [-e, low, screen], [e, low, screen], [e, high, screen], [-e, high, screen], { ao: local ? TRIAL_SHARE.screen * passageVisibility(screen, walls) : 0.05 });
  mb.box('stone_khondalite', -h - 1.7, 0, -ends, h + 1.7, y0, -walls, { faces: 'xXyZ', ...FOOT }); // threshold on the side of the court
  if (lod === 2) return;
  // The door stands open, its leaves folded back against the walls.
  for (const s of [1, -1]) {
    const [x0, x1] = s > 0 ? [h - 0.07, h] : [-h, -h + 0.07];
    const [z0, z1] = [dusk + 0.03, walls - 0.12];
    const leaf = (more) => mb.box('wood', x0, y0 + 0.02, z0, x1, GATE.doorTop + 0.05, z1, { color: 0x8a7a70, ao: 0.12, ...more });
    if (local) {
      // The face towards the way through first, as box() does it: the order of the triangles stays. Edges as before.
      const [a0, a1] = [z0, z1].map((z) => TRIAL_SHARE.leaf * passageVisibility(z, walls));
      leaf(s > 0 ? { faces: 'X', aos: [a0, a1, a1, a0] } : { faces: 'x', aos: [a1, a0, a0, a1] });
      leaf({ faces: 'yYz' });
    } else leaf({ faces: s > 0 ? 'XyYz' : 'xyYz' });
  }
}

/** Plan of the main roof: a rectangle whose sides step forward a little in the middle. */
const bayed = (halfX, halfZ) => rathaRing(halfX, halfZ, [[0.47, 0], [1, 0.16]]);

/** Where the ribs stand: five on the projecting middle of a side, two beside it, none on the flanks of the projection. */
function ribPlaces(ring) {
  const all = ring.map((p, i) => {
    const q = ring[(i + 1) % ring.length];
    const [half, middle] = [dist(p, q) / 2, mix(p, q, 0.5)];
    if (half < 0.5) return [];
    const end = 1 - 0.3 / half;
    return Math.min(...middle.map(Math.abs)) < 0.01 ? [-end, -end / 2, 0, end / 2, end] : [-end, end];
  });
  return (i) => all[i];
}

function roofs(mb, { w, l, b, p }, lod, side, style, pilot = false) {
  const lime = limeWear(`roof-${side}`, { column: lod === 0 ? 2.2 : 4 });
  const white = { material: 'temple_limewash', color: PAINT.limewash };
  const half = w + EAVE;
  const plan = lod === 2 ? rectangle(half, b + EAVE) : bayed(half, b + EAVE);
  const main = ribbedRoof(mb, { ring: plan, y: GATE.eave, height: GATE.roof - GATE.eave, stacks: GATE.tiers, top: GATE.roofTopHalf / half, soffit: 0.96, lod, ...white, wear: lime, places: ribPlaces(plan) });
  pidhaCrown(mb, { y: main.y, top: GATE.top, radius: GATE.amalakaRadius, lod, ...white, ribs: 44, wear: limeWear(`crown-${side}`), wheel: 0.62 });
  if (lod === 0) crownLions(mb, main.y, GATE.roofTopHalf);
  const bare = style.porch === 'stone';
  const cover = bare ? { material: STONE.material, color: tintFor(STONE.material, 0x534c4b) } : white;
  for (const s of lod === 2 ? [1] : [1, -1]) {
    const [z0, z1] = [b - 1.2, l + EAVE];
    const cz = (s * (z0 + z1)) / 2;
    const wear = bare ? stoneWear(`porch-roof-${side}-${s}`, { column: 1.5, patch: 0.3, ochre: 0.05 }) : lime;
    const top = slabRoof(mb, { ring: rectangle(p + EAVE, (z1 - z0) / 2, 0, cz), cz, y: GATE.eave, height: GATE.porchRoof - GATE.eave, stacks: GATE.porchTiers, top: GATE.porchTopHalf / (p + EAVE), soffit: 0.9, lod, ...cover, wear, hidden: [0, -s], porchCusps: pilot && side === 'east' && s === 1 && lod < 2 });
    mb.within(at(0, 0, cz), () => porchCrown(mb, top, bare ? { material: CARVED, color: STONE.smooth } : white, lod));
  }
}

/** Crown of a porch: neck, a flat ribbed cushion, a low cap, a round pot and a square-shouldered bud, each clearly set off from the next. */
function porchCrown(mb, { y, ring }, { material, color }, lod) {
  const [r, h] = [GATE.porchAmalakaRadius, GATE.porchTop - y];
  // The neck stands on the last slab, whose shorter side differs from porch to porch.
  const room = Math.min(...[0, 1].map((k) => Math.max(...ring.map((p) => p[k])) - Math.min(...ring.map((p) => p[k])))) / 2;
  const neck = Math.min(0.8, (0.97 * room) / r);
  const row = ([s, t, ao, soil, sharp]) => [s * r, y + t * h, ao, soil, sharp];
  if (lod === 2) return mb.lathe(material, [[0.76, 0], [1, 0.16], [0.9, 0.34], [0.55, 0.42], [0.22, 0.58], [0.29, 0.7], [0, 1]].map((p) => row(p).slice(0, 2)), 6, { color, smooth: true });
  const look = { segments: lod ? 10 : 18, color };
  turned(mb, material, [[neck, 0, 0.5], [0.95 * neck, 0.1, 0.3]].map(row), look);
  amalaka(mb, material, y + 0.09 * h, y + 0.37 * h, r, lod, { ribs: 26, color, neck: 0.66 });
  turned(mb, material, [[0.56, 0.35, 0.6], [0.64, 0.39, 1, 0, true], [0.56, 0.45], [0.36, 0.53], [0.17, 0.57, 0.6, 0, true]].map(row), look);
  turned(mb, material, [[0.17, 0.57, 0.5], [0.3, 0.63, 0.8], [0.32, 0.69], [0.2, 0.755, 0.8], [0.12, 0.77, 0.5]].map(row), look);
  return turned(mb, material, [[0.12, 0.77, 0.5], [0.2, 0.8, 0.8], [0.2, 0.86], [0.14, 0.94], [0.05, 1, 1, 0, true], [0, 1]].map(row), { ...look, segments: 8 });
}

/** Small lions at the foot of the crown stone: one over the middle of each side, one at every corner. */
function crownLions(mb, y, half) {
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4;
    const d = (half - 0.42) * (k % 2 ? 1.28 : 1);
    const [s, c] = [Math.sin(a) * 0.42, Math.cos(a) * 0.42];
    mb.within([c, 0, s, Math.sin(a) * d, 0, 0.42, 0, y, -s, 0, c, Math.cos(a) * d], () => roofLion(mb));
  }
}
