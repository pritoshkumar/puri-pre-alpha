// What stands in the Shree Mandira Parikrama corridor: raised green at the foot of the wall, posts, lamps, trees, shelters and
// amenity buildings. Built from published DESIGN FACTS (order, width and planting of the strips, sizes and sides of the
// amenities), not from an as-built survey. The paving itself comes from the world data.

import { withWinding } from '../shared/polygon.js';
import { drawnAs } from '../shared/tree_models.js';
import { Rng } from '../shared/rng.js';
import { BED, BOLLARD_RADIUS, corridorPlan, forecourtLamps, LAMP_RADIUS, roundedOffset, SHELTER } from './corridor_plan.js';
import { moulded, offsetLine, polygonRing, range, rect, skin } from './geom.js';
import { closedDoor, kalasha, lettering, PAINT, pidhaRoof, tintFor } from './ornament.js';
import { clippedTwigs, leafy, shrub } from './plants.js';

const BRONZE = 0x8f5f35; // painted lamp posts, ochre brown
const SAND = 0xe6d3bd; // pale pink-buff stone
const BUFF = tintFor('stone_khondalite', 0xa29078); // the same on the material for masonry, which is browner
const HEDGE = Object.freeze({ d: 4.35, width: 0.6, top: 0.98 });

export function buildCorridor(work) {
  const { lod, mb } = work;
  const find = (id) => work.find(id);
  const plan = corridorPlan(find);
  const y = work.ground(work.landmark.x, work.landmark.z);

  plan.beds.forEach((bed, i) => greenBed(work, bed, y, i));
  for (const line of plan.kerbs) kerb(work, line, y);
  for (const frame of [...plan.lamps, ...forecourtLamps(find)]) {
    const base = work.ground(frame.x, frame.z);
    if (lod < 2) mb.within(frame.matrix(base), () => lamp(mb, lod));
    work.post('lamp', frame.x, frame.z, LAMP_RADIUS, base, base + LAMP.height);
  }
  for (const { x, z } of plan.bollards) {
    const base = work.ground(x, z);
    if (lod < 2) mb.within([1, 0, 0, x, 0, 1, 0, base, 0, 0, 1, z], () => bollard(mb, lod));
    work.post('bollard', x, z, BOLLARD_RADIUS, base, base + 0.9);
  }
  for (const t of plan.trees) {
    const base = work.ground(t.x, t.z);
    work.instances.push({ ...drawnAs('broadleaf', t.kind, t.scale), x: t.x, y: base, z: t.z, yaw: t.yaw });
    work.post('tree', t.x, t.z, 0.22 * t.scale, base, base + 2.4 * t.scale);
  }
  for (const frame of plan.shelters) shelter(work, frame);
  for (const block of plan.blocks) amenity(work, block);
  for (const frame of plan.signs) sign(work, frame);

  const { lane } = plan.gates.west;
  const [lx, lz] = lane.out([14, 12]);
  work.label(work.landmark.name ?? { en: 'Shree Mandira Parikrama' }, lx, y + 3.2, lz, 'place', { src: work.landmark.nameSrc ?? work.landmark.src });
  work.rests('order and width of the strips, on the north, west and south side only', 'published', 'design description, not a survey; the nine strips add up to 72.5 m, the remaining 2.5 m of the stated 75 m are unexplained');
  work.rests('raised green 5 m wide and one foot high at the foot of the wall, beside 2 m of paving', 'published');
  work.rests('five shelters of 13 m2 (two west, three south); toilets, kiosks, police and ATM rooms with their sizes and sides', 'published', 'places along the side and appearance are modelled');
  work.rests('rows of trees on both sides of the outer walk', 'published', 'species simplified to one kind of young broadleaf tree');
  work.rests('lamps, posts, kerbs, hedge, shrubs, signs: form and spacing', 'modelled', 'form after photographs of January and November 2024');
  work.rests('lamps beside the Lion Gate', 'modelled');
}

/** Five metres of raised green with a stone kerb and a hedge, and the paving in front of it. */
function greenBed(work, { line, ring }, y, index) {
  const { lod, mb } = work;
  const inner = offsetLine(ring, -0.24);
  const hole = inner.slice().reverse();
  skin(mb, 'stone_khondalite', moulded(ring, lod === 0 ? [[0, 0, 0.6], [0, BED.kerb - 0.1], [0.05, BED.kerb - 0.07, 0.8], [0.05, BED.kerb]] : [[0, 0, 0.6], [0, BED.kerb]], { y }), { color: BUFF });
  mb.cap('stone_khondalite', [lod === 0 ? offsetLine(ring, 0.05) : ring, hole], y + BED.kerb, { color: BUFF });
  if (lod < 2) mb.walls('stone_khondalite', hole, y + BED.soil, y + BED.kerb, { color: BUFF, aoBottom: 0.5 });
  mb.cap('grass', [inner], y + (lod < 2 ? BED.soil : BED.kerb), { ao: 0.85, color: 0xd8e0c0 });
  work.solid('green-bed', ring, y, y + BED.kerb);

  // Two metres of paving between the bed and the inner walk, flush with the walk.
  if (lod < 2) {
    const strip = withWinding([...roundedOffset(line, 7.02), ...roundedOffset(line, BED.to).reverse()]);
    mb.cap('stone_paving', [strip], y + 0.052, { color: SAND });
  }

  const middle = roundedOffset(line, HEDGE.d);
  const ends = trim(middle, 0.5);
  const half = HEDGE.width / 2;
  const hedge = withWinding([...offsetLine(ends, half, false), ...offsetLine(ends, -half, false).reverse()]);
  const [low, top] = [y + BED.soil, y + HEDGE.top];
  // A dense dark heart, and near by twigs all over it that end where the shears have passed.
  leafy(mb, lod === 0 ? offsetLine(hedge, -0.1) : hedge, low, top - (lod === 0 ? 0.1 : 0), lod === 0 ? 0x4b5f30 : 0x6d8745);
  const rng = new Rng('parikrama-corridor', 'plants', index);
  if (lod === 0) clippedTwigs(mb, rng, ends, half, low, top);
  work.solid('hedge', hedge, low, top);

  if (lod === 2) return;
  for (const d of [1.3, 2.9]) {
    const row = roundedOffset(line, d);
    let next = 1;
    let s = 0;
    for (let i = 0; i + 1 < row.length; i++) {
      const l = Math.hypot(row[i + 1][0] - row[i][0], row[i + 1][1] - row[i][1]);
      while (next < s + l) {
        const t = (next - s) / l;
        const x = row[i][0] + (row[i + 1][0] - row[i][0]) * t;
        const z = row[i][1] + (row[i + 1][1] - row[i][1]) * t;
        shrub(mb, rng, x, low - 0.02, z, rng.range(0.55, 0.95), lod);
        next += rng.range(1.1, 2.4) * (lod ? 1.6 : 1);
      }
      s += l;
    }
  }
}

/** The line without its first and last `cut` metres. */
function trim(line, cut) {
  const shift = (p, q) => {
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    const k = Math.min(cut, l * 0.9) / l;
    return [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k];
  };
  return [shift(line[0], line[1]), ...line.slice(1, -1), shift(line.at(-1), line.at(-2))];
}

function kerb(work, line, y) {
  const { lod, mb } = work;
  const ring = withWinding([...offsetLine(line, 0.1, false), ...offsetLine(line, -0.1, false).reverse()]);
  const thin = lod === 0 ? ring : simplify(ring);
  if (lod < 2) {
    mb.walls('kerb', thin, y, y + 0.16, { color: SAND, aoBottom: 0.6 });
    mb.cap('kerb', [thin], y + 0.16, { color: SAND });
  }
  work.solid('kerb', simplify(ring), y, y + 0.16);
}

/** Drop points that hardly bend the outline. */
const simplify = (ring) =>
  ring.filter((p, i) => {
    const [a, b] = [ring[(i + ring.length - 1) % ring.length], ring[(i + 1) % ring.length]];
    const cross = (p[0] - a[0]) * (b[1] - p[1]) - (p[1] - a[1]) * (b[0] - p[0]);
    const dot = (p[0] - a[0]) * (b[0] - p[0]) + (p[1] - a[1]) * (b[1] - p[1]);
    return dot <= 0 || Math.abs(cross) > 0.004 * dot;
  });

const LAMP = Object.freeze({ height: 5.1, arm: 0.72 });

/** Post with a fluted shaft, two scrolled arms and round lights. */
function lamp(mb, lod) {
  const { height: h, arm } = LAMP;
  const paint = { color: BRONZE };
  const n = lod === 0 ? 7 : 5;
  const shaft = lod === 0
    ? [[0.17, 0], [0.17, 0.32], [0.12, 0.38], [0.14, 0.62], [0.07, 0.74], [0.06, 2.2], [0.085, 2.26], [0.055, 2.34], [0.045, h - 1], [0.08, h - 0.92], [0.04, h - 0.8], [0, h]]
    : [[0.16, 0], [0.14, 0.6], [0.06, 0.74], [0.045, h - 0.8], [0, h]];
  mb.lathe('metal_painted', shaft, n, paint);
  for (const s of [1, -1]) {
    const curl = lod === 0
      ? [[0, h - 1.0], [0.22, h - 1.02], [0.42, h - 0.82], [0.58, h - 0.55], [arm, h - 0.5], [arm + 0.05, h - 0.62]]
      : [[0, h - 1.0], [0.42, h - 0.85], [arm, h - 0.52]];
    mb.tube('metal_painted', curl.map(([x, y]) => [s * x, y, 0]), lod === 0 ? 0.026 : 0.03, lod === 0 ? 4 : 3, paint);
    if (lod === 0) mb.tube('metal_painted', [[s * 0.05, h - 0.5, 0], [s * 0.22, h - 0.44, 0], [s * 0.3, h - 0.6, 0], [s * 0.17, h - 0.68, 0]], 0.016, 3, paint);
    const [r, cy] = [0.17, h - 0.8];
    const ball = (lod === 0 ? [-1, -0.7, 0, 0.7, 1] : [-1, 0, 1]).map((t) => [Math.sqrt(Math.max(0, 1 - t * t)) * r, cy + t * r]);
    mb.within([1, 0, 0, s * (arm + 0.02), 0, 1, 0, 0, 0, 0, 1, 0], () => {
      mb.lathe('plastic', ball, lod === 0 ? 7 : 5, { smooth: true, color: 0xf7f1e0 });
      if (lod === 0) mb.lathe('metal_painted', [[0, cy + r * 0.88], [0.09, cy + r * 0.9], [0, cy + r * 1.5]], 6, paint);
    });
  }
}

/** Turned stone post, 90 cm high. */
function bollard(mb, lod) {
  const r = BOLLARD_RADIUS;
  const profile = lod === 0
    ? [[r, 0], [r, 0.12], [r * 0.76, 0.17], [r * 0.7, 0.56], [r * 0.96, 0.62], [r * 0.7, 0.68], [r * 0.86, 0.78], [r * 0.5, 0.87], [0, 0.9]]
    : [[r, 0], [r * 0.75, 0.2], [r * 0.9, 0.7], [0, 0.9]];
  mb.lathe('stone_khondalite', profile, lod === 0 ? 8 : 5, { color: BUFF, smooth: true });
}

/** Open shelter of 13 m2 on four pillars, with benches along two sides. */
function shelter(work, frame) {
  const { lod, mb } = work;
  const base = work.ground(frame.x, frame.z);
  const [h, floor, eave] = [SHELTER, 0.3, 3.0];
  mb.within(frame.matrix(base), () => {
    if (lod < 2) {
      mb.box('stone_khondalite', -h - 0.3, 0, -h - 0.3, h + 0.3, floor / 2, h + 0.3, { faces: 'xXzZ', color: BUFF });
      mb.cap('stone_khondalite', [rect(h + 0.3, h + 0.3), rect(h, h).reverse()], floor / 2, { color: BUFF });
      mb.box('stone_khondalite', -h, floor / 2, -h, h, floor, h, { faces: 'xXyzZ', color: BUFF });
    }
    for (const x of [-1, 1]) for (const z of [-1, 1]) {
      mb.within([1, 0, 0, x * (h - 0.25), 0, 1, 0, 0, 0, 0, 1, z * (h - 0.25)], () => {
        const pillar = lod === 0
          ? [[0.2, floor], [0.2, 0.65], [0.14, 0.72], [0.14, 2.3], [0.2, 2.38], [0.2, 2.46], [0.15, 2.52], [0.24, 2.72], [0.24, 2.8]]
          : [[0.17, lod === 2 ? 0 : floor], [0.17, 2.8]];
        const sides = lod === 2 ? 4 : 8;
        skin(mb, 'stone_khondalite', pillar.map(([r, y]) => ({ ring: polygonRing(sides, r, Math.PI / sides), y })), { color: BUFF });
      });
    }
    mb.box('stone_khondalite', -h, 2.8, -h, h, eave, h, { faces: 'xXYzZ', color: BUFF });
    const roof = pidhaRoof(mb, { ring: rect(h + 0.45, h + 0.45), y: eave, height: 1.5, stacks: [4], top: 0.22, soffit: 0.8, lod, color: PAINT.limewash });
    kalasha(mb, 'temple_limewash', roof.y, roof.y + 0.95, 0.3, lod, PAINT.limewash);
    if (lod < 2) for (const s of [1, -1]) mb.box('stone_khondalite', s * (h - 0.5) - 0.22, floor, -h + 0.55, s * (h - 0.5) + 0.22, floor + 0.44, h - 0.55, { faces: 'xXyzZ', color: BUFF });
  });
  work.solid('shelter-step', rect(h + 0.3, h + 0.3), base, base + floor / 2, frame);
  work.solid('shelter-floor', rect(h, h), base, base + floor, frame);
  for (const x of [-1, 1]) {
    for (const z of [-1, 1]) work.post('shelter-pillar', ...frame.out([x * (h - 0.25), z * (h - 0.25)]), 0.2, base, base + 2.8);
    work.solid('shelter-bench', rect(0.22, h - 0.55, x * (h - 0.5), 0), base, base + floor + 0.44, frame);
  }
  work.solid('shelter-roof', rect(h + 0.45, h + 0.45), base + 2.8, base + eave + 0.4, frame);
}

/** One-storey room for a public service: stone-clad, flat roof, closed doors. */
function amenity(work, { frame, halfX, halfZ, name }) {
  const { lod, mb } = work;
  const base = work.ground(frame.x, frame.z);
  const h = 3.4;
  mb.within(frame.matrix(base), () => {
    const profile = lod === 0
      ? [[0.08, 0, 0.6], [0.08, 0.42], [0, 0.48, 0.8], [0, 2.75], [0.1, 2.8, 0.7], [0.1, 2.95], [0.28, 3.0, 0.6], [0.28, 3.12], [0.05, 3.18, 0.8], [0.05, h]]
      : [[0, 0, 0.6], [0, 2.8], [0.28, 3.0, 0.7], [0.05, h]];
    const levels = moulded(rect(halfX, halfZ), profile);
    skin(mb, 'stone_khondalite', levels, { color: BUFF });
    mb.cap('roof_terrace', [levels.at(-1).ring], h, {});
    if (lod === 2) return;
    const doors = Math.max(1, Math.round((halfX * 2) / 4.6));
    for (let k = 0; k < doors; k++) {
      const x = ((k + 0.5) / doors - 0.5) * 2 * halfX;
      mb.within([1, 0, 0, x, 0, 1, 0, 0.02, 0, 0, 1, halfZ + (lod === 0 ? 0.005 : 0.002)], () => closedDoor(mb, { half: 0.5, height: 2.1, lod: 1, leaf: BRONZE, frame: SAND }));
      for (const s of [1, -1]) {
        const cx = x + s * 1.35;
        if (Math.abs(cx) > halfX - 0.5) continue;
        mb.quad('interior_dark', [cx - 0.36, 1.35, halfZ + 0.01], [cx + 0.36, 1.35, halfZ + 0.01], [cx + 0.36, 2.15, halfZ + 0.01], [cx - 0.36, 2.15, halfZ + 0.01], {});
        if (lod === 0) for (const b of range(5)) mb.box('stone_khondalite', cx - 0.36 + b * 0.18 - 0.02, 1.35, halfZ, cx - 0.32 + b * 0.18, 2.15, halfZ + 0.05, { faces: 'xXz', color: BUFF });
      }
    }
  });
  work.solid('amenity', rect(halfX, halfZ), base, base + h, frame);
  const [lx, lz] = frame.out([0, halfZ + 0.3]);
  work.label({ en: name.en, ...(name.or && { or: name.or }) }, lx, base + 2.9, lz, 'amenity', { yaw: frame.yaw, src: 'published', orStatus: name.or ? 'draft: not yet checked by a fluent reader' : null });
}

/** Brown board on two fluted posts that names the walk. */
function sign(work, frame) {
  const { lod, mb } = work;
  const base = work.ground(frame.x, frame.z);
  if (lod < 2) {
    mb.within(frame.matrix(base), () => {
      for (const s of [1, -1]) mb.within([1, 0, 0, s * 1.15, 0, 1, 0, 0, 0, 0, 1, 0], () => mb.lathe('metal_painted', [[0.12, 0], [0.12, 0.3], [0.07, 0.36], [0.06, 2.6], [0.1, 2.66], [0, 2.86]], lod === 0 ? 10 : 5, { color: BRONZE }));
      mb.box('metal_painted', -1.05, 1.75, -0.04, 1.05, 2.5, 0.04, { color: PAINT.signBrown });
      for (const s of [1, -1]) mb.within([s, 0, 0, 0, 0, 1, 0, 0, 0, 0, s, 0], () => lettering(mb, work.faces['place:parikrama_marg'], { half: 1.0, y0: 1.78, y1: 2.47, z: 0.04 }));
    });
  }
  for (const s of [1, -1]) work.solid('sign', rect(0.12, 0.12, s * 1.15), base, base + 2.86, frame); // one can walk through under the board
  work.label({ en: 'Parikrama Marg' }, frame.x, base + 2.125, frame.z, 'sign', { yaw: frame.yaw, width: 2.0, height: 0.7, src: 'modelled', note: 'wording seen on a photograph, which one was not noted' });
}
