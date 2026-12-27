// The platforms of Puri railway station: roofs on posts and what stands under them, and the ways up, because they are higher than a person
// can step: a ramp at the free end of each platform, and steps beside a ramp at both ends of the concourse, where people walk around the
// closed station building.
//
// The outline of the platforms is mapped (OSM); the platforms themselves are drawn by src/ground. The roofs follow photographs of 2015 and
// 2019, see platform_plan.js. Every way up is MODELLED.

import { WORLD } from '../shared/world_config.js';
import { isRing, offsetLine, range, rect } from './geom.js';
import { betweenPosts, HALL, openPart, platformEnds, platformPlan, SHED } from './platform_plan.js';
import { BLUE, FOOT, SHAFT, shed } from './platform_roof.js';
import { BENCH_HALF, LAMP, lampPost, NAME, nameBoard, NUMBER, numberBoard, SOLIDS, thing } from './platform_things.js';

export { platformEnds } from './platform_plan.js';

const RISE = WORLD.lift.platform;
const SLOPE = 8; // ramps rise 1 in 8
const STEPS = Object.freeze({ count: 5, going: 0.32 }); // treads below the platform; each riser is a sixth of its height
const RAMP_SHARE = 0.4; // of the width of an end that also has steps
const LINE = 0.1; // m, painted edge
const CLEAR = 0.8; // m between a way and the points at which it begins and ends
const EDGE = Object.freeze({ from: 0.6, wide: 0.12, color: 0xe6b93a }); // m from the edge

/**
 * Stretches along an end, [from, to]: the steps next to the building, the ramp in the rest or, without steps, all of it. A ramp keeps
 * between the edges of its platform as if they went on, because the tracks do.
 */
function layout({ half, building, lean }) {
  const length = RISE * SLOPE;
  if (!building) return { steps: null, ramp: [Math.max(-half, lean[0] * length - half), Math.min(half, lean[1] * length + half)] };
  const cut = half * (1 - 2 * RAMP_SHARE);
  return building < 0 ? { steps: [-half, cut], ramp: [cut, half] } : { steps: [-cut, half], ramp: [-half, -cut] };
}

/**
 * Foot and top of every way up, for the walk graph: on level ground, with both feet clear of the slope or the steps.
 * @param {any[]} landmarks all entries of landmarks.json
 * @returns {Array<{id: string, foot: [number, number], top: [number, number], width: number}>}
 */
export function platformWays(landmarks) {
  const find = (id) => landmarks.find((l) => l.id === id)?.rings?.[0] ?? null;
  const outline = find('puri-platforms');
  if (!isRing(outline)) return [];
  return platformEnds(outline, find('puri-station')).flatMap((end, i) =>
    Object.entries(layout(end)).filter(([, span]) => span).map(([kind, [a, b]]) => {
      const reach = kind === 'ramp' ? RISE * SLOPE : STEPS.count * STEPS.going;
      return { id: `${kind}-${i}`, foot: end.frame.out([(a + b) / 2, reach + CLEAR]), top: end.frame.out([(a + b) / 2, -CLEAR]), width: b - a };
    }),
  );
}

export function buildPlatforms(work) {
  const { landmark, lod, mb } = work;
  const outline = landmark.rings?.[0];
  if (!isRing(outline)) return void work.rests('platforms', 'modelled', 'no outline given: nothing is built');
  const building = work.find('puri-station')?.rings?.[0] ?? null;
  const plan = platformPlan(outline, building);
  roofs(work, plan);
  furniture(work, plan);
  for (const end of platformEnds(outline, building)) {
    const { frame } = end;
    const y = work.ground(frame.x, frame.z);
    const { steps, ramp } = layout(end);
    mb.within(frame.matrix(y), () => {
      slope(mb, ramp, lod);
      if (steps) flight(mb, steps, lod);
    });
    const [a, b] = ramp;
    const length = RISE * SLOPE;
    work.slope('platform-ramp', rect((b - a) / 2, length / 2, (a + b) / 2, length / 2), y, [0, length], y, [0, 0], y + RISE, frame);
    if (!steps) continue;
    const [c, d] = steps;
    for (const { from, to, top } of treads()) work.solid('platform-step', rect((d - c) / 2, (to - from) / 2, (c + d) / 2, (from + to) / 2), y, y + top, frame);
  }
  work.rests('outline of the platforms', landmark.src);
  work.rests('roofs: one row of steel posts about 9 m apart, trusses and lattice girders, corrugated sheets, blue on top, tube lamps and fans', 'derived', 'photographs of 2015 and 2019; heights and widths estimated from them');
  work.rests('benches with red slats, stone seats round the posts, luggage trolleys, white numbers on blue', 'derived', 'the same photographs');
  work.rests('which platform has which number', 'derived', 'on a photograph of 2019 a siding and open land lie beside platform 1, as beside the north-western platform on the map');
  work.rests('how far the roofs reach, the roof over the concourse, closed kiosks, water taps, bins, lamp posts, name boards, painted lines, and where each of them stands', 'modelled', 'as usual at Indian stations; how the platforms look in 2026, during the reconstruction, is not known');
  work.rests('name on the boards in Odia', 'published', 'the line in Hindi that such boards have is missing');
  work.rests('ramps at the platform ends, steps and ramps at both ends of the concourse', 'modelled', 'slope 1 in 8, risers of 15 cm; that there is a way up at each of these places is assumed');
}

/** The roofs over the three arms and over the concourse, with their posts. */
function roofs(work, { arms, hall }) {
  const { lod, mb } = work;
  const put = (frame, o) => {
    const y = work.ground(frame.x, frame.z) + RISE;
    mb.within(frame.matrix(y), () => shed(mb, lod, o));
    const { from, to, posts, half, eave, ridge, foot } = o;
    for (const z of posts) {
      for (const [a, b, y0, y1] of FOOT[foot]) work.solid('platform-post', rect(a, b, 0, z), y + y0, y + y1, frame);
      work.solid('platform-post', rect(...SHAFT, 0, z), y + FOOT[foot].at(-1)[3], y + ridge - 0.16, frame);
    }
    work.solid('platform-roof', [[-half(from), from], [half(from), from], [half(to), to], [-half(to), to]], y + eave - 0.16, y + ridge, frame);
  };
  arms.forEach((arm, k) => put(arm.frame, { ...SHED, ...arm, half: (z) => arm.half(Math.max(0, z)) - SHED.inset, foot: k === 2 ? 'seat' : 'plain', cover: BLUE, seed: 11 + k }));
  if (hall) put(hall.frame, { ...HALL, ...hall, half: () => hall.half, foot: 'seat', cover: BLUE, seed: 7 });
}

/** Benches, kiosks, taps, bins, trolleys, lamp posts, boards and the painted lines. */
function furniture(work, { arms, hall }) {
  const { lod, mb } = work;
  const level = (frame) => work.ground(frame.x, frame.z) + RISE;
  const put = (frame, kind, seed) => {
    const y = level(frame);
    mb.within(frame.matrix(y), () => thing(mb, lod, kind, seed));
    for (const [a, b, y0, y1, x = 0, z = 0] of SOLIDS[kind]) work.solid(`platform-${kind}`, rect(a, b, x, z), y + y0, y + y1, frame);
  };
  const name = (frame, spread, foot) => {
    const y = level(frame);
    mb.within(frame.matrix(y), () => nameBoard(mb, lod, work.faces['address:puri:2'], { spread, foot }));
    for (const x of [-spread, spread]) work.solid('platform-name-board', rect(NAME.post, NAME.post, x, 0), y, y + foot, frame);
    work.solid('platform-name-board', rect(NAME.width / 2, NAME.depth / 2), y + foot, y + foot + NAME.height, frame);
    work.label({ en: 'PURI', or: 'ପୁରୀ' }, frame.x, y + foot + NAME.height / 2, frame.z, 'sign', { yaw: frame.yaw, width: NAME.width, height: NAME.height, src: 'published', orStatus: 'as published by the district administration' });
  };
  arms.forEach((arm, k) => {
    for (const { kind, z, turn, seed } of betweenPosts(arm, k)) put(arm.frame.at(0, z, turn), kind, seed);
    for (const t of openPart(arm, BENCH_HALF)) {
      if (t.kind !== 'lamp') {
        put(t.frame, t.kind, t.seed);
        continue;
      }
      const y = level(t.frame);
      mb.within(t.frame.matrix(y), () => lampPost(mb, lod));
      work.post('platform-lamp', t.frame.x, t.frame.z, LAMP.radius, y, y + LAMP.height);
    }
    // The numbers hang on either side under the first bay and then every eight bays, the last ones under the end of the roof.
    const hung = [...arm.posts.filter((_, i) => i % 8 === 0).map((z) => z + 1.6), arm.to - 1.2];
    for (const z of hung) {
      const [y, x] = [level(arm.frame), arm.half(z) - 1.35];
      [x, -x].forEach((side, i) => {
        const at = arm.frame.at(side, z);
        mb.within(at.matrix(y), () => numberBoard(mb, lod, arm.numbers[i], SHED.low + 0.12));
        work.solid('platform-number', rect(NUMBER.size / 2, NUMBER.depth / 2), y + NUMBER.foot, y + NUMBER.foot + NUMBER.size, at);
      });
    }
    const last = arm.at(arm.length - 16);
    name(last.frame, Math.max(0.35, Math.min(0.95, last.half - 2.1)), 2.1);
    edgeLines(work, arm.sides);
  });
  if (!hall) return;
  const along = (x, z, turn = 0) => hall.frame.at(x, z, turn);
  // Between the first two platforms, behind the ends of their tracks; it reads from the concourse and from the trains.
  if (arms.length > 1) name(along(hall.edge - 0.45, hall.posts[1], Math.PI / 2), 0.95, 1.35);
  // Along the wall of the building, and on the part of the concourse that has no roof.
  put(along(hall.wall + 0.75, hall.posts[1] + 5.2), 'taps', 1);
  put(along(hall.wall + 0.6, hall.posts[2] + 6), 'bins', 2);
  put(along(hall.wall + 1.0, hall.posts[4] + 5.4, 0.06), 'trolley', 3);
  for (const z of [9, 22, 31]) if (hall.to + z < hall.length - HALL.ends) put(along(0, hall.to + z), 'benches', 0);
}

/** The line behind which one waits, along both edges of a platform; sides: as they run in the outline and the other way round. */
function edgeLines(work, sides) {
  if (work.lod === 2) return;
  const at = ([x, z]) => [x, work.ground(x, z) + RISE + 0.006, z];
  sides.forEach((side, i) => {
    const s = i ? 1 : -1;
    const [p, q] = [EDGE.from, EDGE.from + EDGE.wide].map((d) => offsetLine(side, s * d, false).map(at));
    for (let k = 1; k < side.length; k++) work.mb.face('road_paint', i ? [p[k - 1], p[k], q[k], q[k - 1]] : [q[k - 1], q[k], p[k], p[k - 1]], { color: EDGE.color });
  });
}

/** Treads from the platform down: each a block that reaches back to the platform. */
const treads = () => range(STEPS.count, (k) => ({ from: k * STEPS.going, to: (k + 1) * STEPS.going, top: (RISE * (STEPS.count - k)) / (STEPS.count + 1) }));

/** Concrete ramp with painted edges. Local z = 0 is the edge of the platform. */
function slope(mb, [a, b], lod) {
  const length = RISE * SLOPE;
  const tone = { color: 0xd8d4ca };
  mb.quad('concrete', [a, 0, length], [b, 0, length], [b, RISE, 0], [a, RISE, 0], tone);
  mb.face('concrete', [[b, 0, length], [b, 0, 0], [b, RISE, 0]], { ...tone, ao: 0.8 });
  mb.face('concrete', [[a, 0, 0], [a, 0, length], [a, RISE, 0]], { ...tone, ao: 0.8 });
  if (lod) return;
  const up = 0.006;
  for (const [x0, x1] of [[a, a + LINE], [b - LINE, b]]) mb.quad('road_paint', [x0, up, length], [x1, up, length], [x1, RISE + up, 0], [x0, RISE + up, 0], { color: 0xf2efe4 });
}

/** Concrete steps with a painted nosing. */
function flight(mb, [a, b], lod) {
  const tone = { color: 0xd8d4ca };
  for (const { from, to, top } of treads()) {
    const below = top - RISE / (STEPS.count + 1);
    mb.quad('concrete', [a, below, to], [b, below, to], [b, top, to], [a, top, to], { ...tone, aos: [0.6, 0.6, 0.95, 0.95] });
    mb.quad('concrete', [a, top, to], [b, top, to], [b, top, from], [a, top, from], { ...tone, aos: [1, 1, 0.75, 0.75] });
    for (const [x, s] of [[a, -1], [b, 1]]) {
      const side = [[x, 0, to], [x, 0, from], [x, top, from], [x, top, to]];
      mb.face('concrete', s > 0 ? side : side.reverse(), { ...tone, ao: 0.8 });
    }
    if (lod === 0) mb.quad('road_paint', [a, top + 0.004, to], [b, top + 0.004, to], [b, top + 0.004, to - 0.05], [a, top + 0.004, to - 0.05], { color: 0xe3c04a });
  }
}
