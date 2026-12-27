import { servingRing } from './bazaar_serving.js';
// Layout of the walled precinct of Shree Jagannath Temple: outer wall, four open gates, the raised outer court with its
// flights of steps, and the closed gates of the inner wall. Plain outlines, no geometry, so that the builder, the tests and
// the data pipeline (walk graph) all work with the same places.
//
// What it rests on: both walls and the gatehouses are mapped (OSM). That the court lies higher than the road, with a flight
// of steps behind every gate, is shown by the 1910 survey plan and by an aerial photograph of 2020. The flights are placed
// after that plan. The height of the court, the parapets and everything that stands in the court are modelled.

import { bounds, closestOnLine, segmentIntersection, withWinding } from '../shared/polygon.js';
import { FORECOURT, GATE, PLAN, PRECINCT } from './facts.js';
import { arcOf, axisTowards, Frame, isRing, mix, offsetLine, range, rect } from './geom.js';

/** The gates in the order in which the outer wall runs (clockwise on a map). */
export const GATE_IDS = Object.freeze({ north: 'north-gate', east: 'lion-gate', south: 'south-gate', west: 'west-gate' });
const OUTWARD = Object.freeze({ north: [0, -1], east: [1, 0], south: [0, 1], west: [-1, 0] });

const EMBED = 1.2; // m by which the walls run into the flank of a gatehouse
const LOOSE = 2.6; // the same where the gatehouse is not mapped and may stand up to 2 m beside its place on the plan
const MIN_LANDING = 3.4; // m between the top step and the inner wall
const PARAPET = 0.35;
export const PARAPET_HEIGHT = 1.0;

/** North-west, north-east, south-east, south-west corner of an outline. */
function cornersOf(ring) {
  const most = (f) => ring.reduce((a, b) => (f(b) > f(a) ? b : a));
  return [most(([x, z]) => -x - z), most(([x, z]) => x - z), most(([x, z]) => x + z), most(([x, z]) => z - x)];
}
const inQuad = ([nw, ne, se, sw], [u, v]) => mix(mix(nw, ne, u), mix(sw, se, u), v);

/**
 * @typedef {object} House a gatehouse: a body with a porch in front and one behind
 * @property {Frame} frame origin in the middle, +z out of the precinct
 * @property {number} halfLength along the way through, porches included
 * @property {number} halfWidth
 * @property {number} bodyHalf half length of the body between the porches
 * @property {number} porchHalf half width of the porches
 * @property {'osm' | 'derived'} src
 */

/** @returns {House} */
export function gateHouse(side, ring, place) {
  if (isRing(ring)) return houseOn(ring, OUTWARD[side]);
  const { halfLength, halfWidth, porchHalf, bodyHalf } = GATE.fallback;
  return { frame: new Frame(...place, ...OUTWARD[side]), halfLength, halfWidth, bodyHalf, porchHalf, src: 'derived' };
}

/** @returns {House} the gatehouse on a mapped outline; its front is the side that comes closest to the direction `out` */
function houseOn(ring, out) {
  const rough = new Frame(0, 0, ...axisTowards(ring, out));
  const local = ring.map((p) => rough.in(p));
  const { minX, maxX, minZ, maxZ } = bounds(local);
  const [cx, cz] = [(minX + maxX) / 2, (minZ + maxZ) / 2];
  const [halfWidth, halfLength] = [(maxX - minX) / 2, (maxZ - minZ) / 2];
  const reach = local.map(([x, z]) => [Math.abs(x - cx), Math.abs(z - cz)]);
  const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
  return {
    frame: rough.at(cx, cz),
    halfLength,
    halfWidth,
    bodyHalf: mean(reach.filter(([x]) => x > 0.75 * halfWidth).map(([, z]) => z)),
    porchHalf: mean(reach.filter(([, z]) => z > 0.85 * halfLength).map(([x]) => x)),
    src: 'osm',
  };
}

/**
 * The way through a mapped gatehouse as it is modelled: down the middle along the axis of its own outline, which need not be
 * square to the wall it stands in (6.8 degrees off at the Lion Gate). For passage.line in landmarks.json and the walk graph.
 * @param {Array<[number, number]>} ring outline of the gatehouse
 * @param {[number, number]} out rough direction out of the precinct
 * @param {number} [beyond] metres between the gatehouse and the ends of the line
 * @returns {{outside: [number, number], inside: [number, number], width: number, height: number}} width and height of the opening
 */
export function gatePassage(ring, out, beyond = 1) {
  const { frame, halfLength } = houseOn(ring, out);
  return { outside: frame.out([0, halfLength + beyond]), inside: frame.out([0, -halfLength - beyond]), width: 2 * GATE.passageHalf, height: GATE.doorTop };
}

export const houseOutline = ({ halfWidth: w, halfLength: l, bodyHalf: b, porchHalf: p }) => [
  [-p, -l], [p, -l], [p, -b], [w, -b], [w, b], [p, b], [p, l], [-p, l], [-p, b], [-w, b], [-w, -b], [-p, -b],
];

/** The steps behind a gate. z runs outward from the wall line, so the flight climbs towards smaller z. */
function flightOf(side, gate, wall) {
  const { count, broad, broadGoing, smallBelow, smallAbove, smallGoing, rise, halfWidth } = PRECINCT.steps;
  const plan = PLAN.flights[side];
  const nearGate = gate - 0.6;
  let goings;
  let foot = nearGate;
  if (side === 'east') goings = [...range(smallBelow, () => smallGoing), ...range(broad, () => broadGoing), ...range(smallAbove, () => smallGoing)];
  else {
    goings = range(count, () => (plan?.run ?? count * 0.32) / count);
    if (plan) foot = Math.min(nearGate, plan.foot ? -plan.foot : wall + plan.landing + plan.run);
  }
  const run = goings.reduce((a, b) => a + b, 0);
  const fit = Math.min(1, (foot - wall - MIN_LANDING) / run);
  let z = foot;
  const treads = goings.map((going, i) => {
    const from = z;
    z -= going * fit;
    return { from, to: z, y: PRECINCT.passageFloor + (i + 1) * rise };
  });
  return { halfWidth: side === 'east' ? halfWidth : (plan?.halfWidth ?? 5.65), foot, top: z, treads };
}

function edgeFrame(ring, hit) {
  const p = ring[hit.index];
  const q = ring[(hit.index + 1) % ring.length];
  return new Frame(hit.x, hit.z, q[1] - p[1], p[0] - q[0]);
}

/** Frame in the north-east corner of the wall: x runs westwards along the north wall, z out of the precinct. */
const cornerFrame = (nw, ne) => new Frame(ne[0], ne[1], ne[1] - nw[1], nw[0] - ne[0]);

/**
 * @param {(id: string) => any} find entry of landmarks.json by id, or null
 * All heights are above the ground outside.
 */
export function courtPlan(find) {
  const precinct = find('jagannath-precinct');
  const mapped = isRing(precinct?.rings?.[0]);
  const outer = mapped
    ? withWinding(precinct.rings[0])
    : withWinding(rect(PRECINCT.outer[0] / 2, PRECINCT.outer[1] / 2, precinct?.x ?? 0, precinct?.z ?? 0));
  const outerCorners = cornersOf(outer);
  const innerRing = find('jagannath-inner-wall')?.rings?.[0];
  const inner = withWinding(isRing(innerRing) ? innerRing : PLAN.inner.map((s) => inQuad(outerCorners, s)));
  const innerCorners = cornersOf(inner);
  const innerFoot = offsetLine(inner, -0.5);

  const gates = Object.entries(GATE_IDS).map(([side, id]) => {
    const house = gateHouse(side, find(id)?.rings?.[0], inQuad(outerCorners, PLAN.gates[side]));
    const hit = closestOnLine(house.frame.x, house.frame.z, outer, true);
    const lane = edgeFrame(outer, hit); // origin where the way crosses the wall line
    const depth = (x, z) => lane.in(house.frame.out([x, z]))[1];
    const { halfWidth, halfLength, bodyHalf, porchHalf } = house;
    const behindBody = Math.max(depth(-halfWidth, -bodyHalf), depth(halfWidth, -bodyHalf)) + 0.35;
    const behindPorch = Math.min(depth(-porchHalf, -halfLength), depth(porchHalf, -halfLength));

    // Straight ahead to the inner wall.
    const [a, b] = [lane.out([0, 0]), lane.out([0, -500])];
    const crossings = inner.map((p, i) => segmentIntersection(a, b, p, inner[(i + 1) % inner.length])).filter(Boolean);
    if (!crossings.length) throw new Error(`${id}: the way through it does not lead to the inner wall`);
    const wall = -500 * Math.min(...crossings.map((c) => c.t));
    const ahead = lane.out([0, wall]);
    const gateAt = side === 'south' ? inQuad(innerCorners, PLAN.southInnerGate) : ahead;
    return {
      side,
      id,
      house,
      lane,
      along: hit.along,
      cut: halfWidth - (house.src === 'osm' ? EMBED : LOOSE),
      behindBody,
      behindPorch,
      wall,
      innerAlong: closestOnLine(...lane.out([0, wall - 0.5]), innerFoot, true).along,
      flight: flightOf(side, behindPorch, wall),
      innerGate: edgeFrame(inner, closestOnLine(...gateAt, inner, true)),
    };
  });
  gates.sort((p, q) => p.along - q.along);

  // Between one gate and the next along the wall: a stretch of outer wall and a quarter of the raised court behind it.
  const quarters = gates.map((from, i) => {
    const to = gates[(i + 1) % gates.length];
    const wall = arcOf(outer, from.along + from.cut, to.along - to.cut);
    const side = (gate, s) => {
      const { flight, cut, behindBody, lane } = gate;
      return lane.ring([[s * cut, behindBody], [s * flight.halfWidth, behindBody], [s * flight.halfWidth, flight.top], [0, flight.top]]);
    };
    return {
      wall,
      court: withWinding([
        ...offsetLine(wall, -(PRECINCT.wallThickness - 0.3), false),
        ...side(to, 1),
        ...arcOf(innerFoot, from.innerAlong, to.innerAlong).reverse(),
        ...side(from, -1).reverse(),
      ]),
    };
  });

  const parapets = gates.flatMap(({ side, lane, cut, behindBody: z, flight: { halfWidth: w, top } }) =>
    [1, -1].map((s) => ({
      id: `parapet-${side}-${s > 0 ? 'right' : 'left'}`,
      ring: withWinding(
        lane.ring([[s * cut, z], [s * w, z], [s * w, top], [s * (w + PARAPET), top], [s * (w + PARAPET), z + PARAPET], [s * cut, z + PARAPET]]),
      ),
    })),
  );

  const kitchen = find('temple-kitchen')?.rings;
  const east = gates.find((g) => g.side === 'east').lane;
  const market = cornerFrame(outerCorners[0], outerCorners[1]);
  return {
    outer,
    inner,
    gates,
    quarters,
    parapets,
    /** Place on the 1910 plan inside the inner wall, given as a share of that wall. */
    withinInner: (share) => inQuad(innerCorners, share),
    basis: { outer: mapped ? 'osm' : 'published', inner: isRing(innerRing) ? 'osm' : 'derived' },
    kitchenMapped: Boolean(kitchen),
    kitchen: kitchen ?? [PLAN.kitchen.map((s) => inQuad(outerCorners, s))],
    bathingPlatform: PLAN.bathingPlatform.map((s) => inQuad(outerCorners, s)),
    /**
     * Small buildings on the court: middle, half size. The two against the east wall are on the 1910 plan; their place and the form of
     * what rises above the wall are derived from photographs.
     */
    pavilions: [
      { frame: east.at(17.7, -5.4), half: 3.0, form: 'open', wall: 4.4 },
      { frame: east.at(-29, -5.4), half: 3.4, form: 'loggia', wall: 4.4 },
      { frame: east.at(-13.5, -21), half: 2.5, stacks: [3, 3], wall: 3.6 },
      { frame: east.at(-13.5, -33), half: 2.3, stacks: [3, 3], wall: 3.4 },
      { frame: east.at(12.5, -21), half: 2.3, stacks: [6], wall: 3.0 },
    ],
    /** Market sheds in the north-east of the court (Ananda Bazaar): middle, half length, half depth. */
    sheds: [[52, -13.5, 12, 3.4], [21, -11.5, 11, 3.4], [48, -31.5, 9.5, 3.2]].map(([x, z, halfX, halfZ]) => ({ frame: market.at(x, z), halfX, halfZ })).concat([{ frame: market.at(28.5, -46, Math.PI / 2), halfX: 9.5, halfZ: 3.0 }]),
  };
}

/**
 * The two buildings beside the Lion Gate, outside the precinct: from the front given in facts.js back to the outer wall.
 * @returns {Array<{id: string, frame: Frame, from: number, to: number, front: number, back: [number, number], ring: Array<[number, number]>}>}
 *   in the frame of the gatehouse; back: local z of the wall at `from` and `to`
 */
export function forecourtHouses({ outer, gates }) {
  const { frame } = gates.find((g) => g.side === 'east').house;
  return FORECOURT.houses.map(({ id, from, to, front }) => {
    const back = [from, to].map((x) => {
      const [a, b] = [frame.out([x, -20]), frame.out([x, 20])];
      const hits = outer.map((p, i) => segmentIntersection(a, b, p, outer[(i + 1) % outer.length])).filter(Boolean);
      return -20 + 40 * Math.max(...hits.map((c) => c.t)) + 0.05; // just outside the mapped line
    });
    return { id, frame, from, to, front, back, ring: withWinding(frame.ring([[from, back[0]], [to, back[1]], [to, front], [from, front]])) };
  });
}

/**
 * The planted strip at the foot of the outer wall south of the Lion Gate, in the frame of the way through the gate: +z away from the wall,
 * smaller x further south. depth: from the wall to its front; cabinet: x of the grey box that stands in it. derived, +/- 0.8 m.
 */
export function forecourtBed({ gates }) {
  const { lane: frame } = gates.find((g) => g.side === 'east');
  const [from, to, depth] = [-38.5, -14.8, 5.0];
  return { frame, from, to, depth, cabinet: -28, ring: withWinding(frame.ring([[from, 0.02], [to, 0.02], [to, depth], [from, depth]])) };
}

/** Outlines a person cannot walk through on the court and beside the Lion Gate, for the walk graph. Mapped buildings are not repeated here. */
export function courtObstacles(landmarks) {
  const plan = courtPlan((id) => landmarks.find((l) => l.id === id) ?? null);
  return [
    ...forecourtHouses(plan).map(({ id, ring }) => ({ id, ring })),
    { id: 'forecourt-bed', ring: forecourtBed(plan).ring },
    ...plan.parapets,
    ...plan.pavilions.map(({ frame, half }, i) => ({ id: `pavilion-${i}`, ring: withWinding(frame.ring(rect(half, half))) })),
    ...plan.sheds.map(({ frame, halfX, halfZ }, i) => ({ id: `shed-${i}`, ring: withWinding(frame.ring(rect(halfX, halfZ))) })),
    { id: 'modelled-serving-table', ring: withWinding(servingRing(plan)) },
    ...plan.gates.map(({ side, innerGate }) => ({ id: `inner-gate-${side}`, ring: withWinding(innerGate.ring(rect(INNER_GATE.halfWidth(side), 1.2))) })),
  ];
}

/** Gatehouses in the inner wall. modelled; the eastern one is the widest on the 1910 plan. */
export const INNER_GATE = Object.freeze({
  halfWidth: (side) => (side === 'east' ? 5.0 : 3.3),
  proud: 0.8, // m in front of the wall
  above: (side) => (side === 'east' ? 2.4 : 1.4), // m above the top of the wall
});
