// Shree Gundicha Temple, seen from outside: the compound wall, its closed gates, the roofs and trees that show above it.
// The outline of the compound is mapped, the buildings inside stand on traced roofs, heights are published. Nobody can enter.

import { centroid, closestOnLine, withWinding } from '../shared/polygon.js';
import { guardian, guardianSize, roofLion } from './beasts.js';
import { compoundWall, flatBlock, scatterTrees } from './blocks.js';
import { at, carvedStrip, courses, GATE_PAINT, nineArches } from './carving.js';
import { GUNDICHA } from './facts.js';
import { slabRoof } from './gate_roof.js';
import { axisTowards, Frame, isRing, moulded, range, rathaRing, rect, skin } from './geom.js';
import { kalingaTemple } from './kalinga.js';
import { BOARD, board, onEdges, PAINT, tintFor, turned } from './ornament.js';
import { limeWear } from './wear.js';

const SKY = tintFor('plaster', 0xb6c8ea); // pale blue, a little towards lilac, of the west gate, walls and roof alike
const DARK = 0x2f343c; // niches between the stacks of the roof, ground of the frieze
const RED = 0xb0503f;
const OCHRE = 0xc08a48;
const WALL = 0xf0dcb8;
const PROUD = 1.5; // m by which a gate stands in front of the wall
const GOLD = 0xc9973a;
const STONE = Object.freeze({ material: 'temple_limewash', color: 0xd3cfc3 }); // light grey sandstone
const ROOFS = Object.freeze({ material: 'temple_limewash', color: 0xe9e4d6 });

/** Compound outline, gate frames (front outwards) and the frame of the main group. No geometry. */
export function gundichaPlan(landmark) {
  const mapped = isRing(landmark.rings?.[0]);
  const ring = withWinding(mapped ? landmark.rings[0] : rect(GUNDICHA.wall[0] / 2, GUNDICHA.wall[1] / 2, landmark.x, landmark.z));
  const roofs = new Map((landmark.roofprints ?? []).map((r) => [r.id, withWinding(r.rings[0])]));
  const named = Object.fromEntries(Object.entries(GUNDICHA.roofs).map(([role, id]) => [role, roofs.get(id) ?? null]));
  const middle = centroid(ring);

  const { halfDepth } = GUNDICHA.gate;
  const gateAt = (roof, toward) => {
    const at = roof ? centroid(roof) : [middle[0] + toward[0] * 200, middle[1] + toward[1] * 200];
    const hit = closestOnLine(...at, ring, true);
    const [p, q] = [ring[hit.index], ring[(hit.index + 1) % ring.length]];
    return new Frame(hit.x, hit.z, q[1] - p[1], p[0] - q[0]).at(0, PROUD - halfDepth);
  };
  const west = gateAt(named.westGate, [-1, 0]);
  const east = gateAt(named.eastGate, [1, 0]);

  let group;
  if (named.group) {
    const [fx, fz] = axisTowards(named.group, [1, 0]);
    const rough = new Frame(0, 0, fx, fz);
    const local = named.group.map((p) => rough.in(p));
    const mid = (k) => (Math.min(...local.map((p) => p[k])) + Math.max(...local.map((p) => p[k]))) / 2;
    group = rough.at(mid(0), mid(1));
  } else group = new Frame(middle[0], middle[1], east.s, east.c);

  const others = [...roofs].filter(([id]) => !Object.values(GUNDICHA.roofs).includes(id)).map(([id, r]) => ({ id, ring: r }));
  return { mapped, ring, west, east, group, gallery: named.gallery, others, traced: roofs.size > 0 };
}

export function buildGundicha(work) {
  const { landmark, lod, mb } = work;
  const plan = gundichaPlan(landmark);
  const y = work.ground(plan.west.x, plan.west.z);
  const { gate, wallHeight, wallThickness } = GUNDICHA;

  const opening = (frame) => ({ at: frame.out([0, gate.halfDepth - PROUD]), half: gate.halfWidth - 0.5 });
  compoundWall(work, { ring: plan.ring, openings: [opening(plan.west), opening(plan.east)], y, coping: wallHeight - 0.95, top: wallHeight, thickness: wallThickness, color: WALL, band: PAINT.redBand });

  mb.within(plan.west.matrix(y), () => gateway(mb, lod, true));
  mb.within(plan.east.matrix(y), () => gateway(mb, Math.max(lod, 1), false));
  for (const frame of [plan.west, plan.east]) {
    work.solid('gate', rect(gate.halfWidth + 0.1, gate.halfDepth + 0.1), y, y + gate.eave, frame);
    work.solid('gate-step', rect(STEP.halfWidth, STEP.depth / 2, 0, gate.halfDepth + STEP.depth / 2), y, y + STEP.height, frame);
    for (const s of [1, -1]) work.solid('guardian', rect(PLINTH.halfX, PLINTH.halfZ, s * PLINTH.at, gate.halfDepth + PLINTH.halfZ + 0.1), y, y + PLINTH.height + guardianSize('lion') * PLINTH.scale, frame);
  }

  // The main group and the inner buildings, of which the street sees little more than the roofs.
  const blocks = [];
  mb.within(plan.group.matrix(y), () => blocks.push(...kalingaTemple(mb, { row: GUNDICHA.row, lod: Math.min(2, lod + 1), rough: 2, door: false, stone: STONE, wall: STONE, cover: ROOFS })));
  for (const b of blocks) work.solid('main-group', rect(b.halfX, b.halfZ, b.x, b.z), y, y + b.height * 0.5, plan.group);
  if (plan.gallery) flatBlock(work, { ring: plan.gallery, y, height: GUNDICHA.innerWall, color: 0xe8dcc2, key: 'gundicha-gallery', bare: true, tag: 'gallery' });
  for (const { id, ring } of plan.others) flatBlock(work, { ring, y, height: 3.6, color: 0xe9dcbc, key: id, bare: closestOnLine(...centroid(ring), plan.ring, true).dist > 7, tag: 'outbuilding' });

  const taken = [...plan.others.map((o) => o.ring), ...(plan.gallery ? [plan.gallery] : []), ...blocks.map((b) => plan.group.ring(rect(b.halfX, b.halfZ, b.x, b.z))), ...[plan.west, plan.east].map((f) => f.ring(rect(gate.halfWidth, gate.halfDepth)))];
  scatterTrees(work, { ring: plan.ring, avoid: taken, key: 'gundicha-garden', count: 74, spacing: 6.8, margin: 5.5, kinds: [['broadleaf', [0.9, 1.25]], ['broadleaf', [0.9, 1.25]], ['coconut', [0.85, 1.15]]] });

  // Beside the gate, against the wall.
  const stand = plan.west.at(-(gate.halfWidth + 0.5 + BOARD.width / 2), gate.halfDepth - PROUD + BOARD.depth + 0.25);
  mb.within(stand.matrix(y), () => board(mb, lod));
  work.solid('notice-board', rect(BOARD.width / 2, BOARD.depth / 2 + 0.05, 0, -BOARD.depth / 2 - 0.05), y, y + BOARD.foot + BOARD.height, stand);
  work.notice('gundicha', stand.x, y + BOARD.foot + BOARD.height / 2, stand.z, stand.yaw);
  const [lx, lz] = plan.west.out([0, gate.halfDepth]);
  work.label(landmark.name ?? { en: 'Gundicha Temple' }, lx, y + 7, lz, 'landmark', { src: landmark.src });

  work.rests('compound, outline', plan.mapped ? 'osm' : 'published', plan.mapped ? 'mapped 149 x 147 m; the published 132 x 98 m would not reach the mapped streets' : '432 x 321 ft');
  work.rests('compound wall 6.1 m high, 1.57 m thick, battlements', 'published');
  work.rests('west gate, height 12.2 m', 'published');
  work.rests('west gate, proportions, slabs of the roof, colours', 'derived', 'two photographs of 2024, widths +/- 15 %');
  work.rests('west gate, place', plan.traced ? 'overture' : 'modelled', 'traced roof, moved about 5 m outwards so that the gate stands in the mapped wall');
  work.rests('second gate in the east', plan.traced ? 'derived' : 'modelled', 'a traced roof lies in the east wall and Wikipedia names an east gate; a thesis puts the second gate in the north. Its form is modelled');
  work.rests('main group: sizes and heights of the four buildings', 'published');
  work.rests('main group, place and direction', plan.traced ? 'overture' : 'modelled');
  if (plan.traced) work.rests('outbuildings, outline', 'overture', 'heights 3.6 m modelled; the inner gallery takes the published 5.5 m of the inner wall');
  work.rests('trees, notice', 'modelled');
}

/** Mapped name of the west gate. */
export const buildGundichaGate = (work) => {
  // The gate itself belongs to the compound (buildGundicha); this entry of landmarks.json only carries its mapped name.
  const compound = work.find('gundicha-temple');
  const { landmark } = work;
  const frame = compound ? gundichaPlan(compound).west : new Frame(landmark.x, landmark.z, -1, 0);
  const [x, z] = frame.out([0, GUNDICHA.gate.halfDepth]);
  if (landmark.name) work.label(landmark.name, x, work.ground(x, z) + 5.6, z, 'gate', { src: landmark.src });
  work.rests('name of the gate', landmark.src);
};

const STEP = Object.freeze({ halfWidth: 2.3, depth: 1.0, height: 0.3 });
const PLINTH = Object.freeze({ at: 3.05, halfX: 0.62, halfZ: 0.85, height: 1.0, scale: 0.86 });

/**
 * Gate of the pidha order: a square body with a shut double door, roof in three stacks. Front at +z. The painted one is the west gate
 * after photographs of July and September 2024; of the other no photograph was found, and it stays plain.
 */
function gateway(mb, lod, painted) {
  const { halfWidth: w, halfDepth: d, eave, roof, doorHalf, doorHeight, tiers, topShare, radius } = GUNDICHA.gate;
  const color = painted ? SKY : 0xeadfc6;
  const wear = lod === 0 ? limeWear('gundicha-gate', { column: 2 }) : null;
  const plan = lod === 2 ? rect(w, d) : rathaRing(w, d, [[0.62, 0], [1, 0.32]]);
  const profile = lod === 0
    ? [[0.2, 0, 0.5, 0.8], [0.2, 0.36, 1, 0.4], [0.08, 0.44, 0.7], [0.08, 0.56, 0.7], [0.16, 0.64], [0.16, 0.86], [0.04, 0.94, 0.7], [0.04, 1.02, 0.7], [0.1, 1.1], [0.1, 1.26],
      ...courses(1.3, 2.9, 5, 0.05), [0, 2.96, 0.7, 0.2], [0, 4.0, 1, 0.1], ...courses(4.0, eave - 0.98, 5, 0.05),
      [0.08, eave - 0.94, 0.7], [0.08, eave - 0.8], [0.02, eave - 0.74, 0.6], [0.02, eave - 0.62, 0.6], [0.16, eave - 0.52, 0.8], [0.16, eave - 0.36], [0.06, eave - 0.3, 0.6], [0.06, eave - 0.2, 0.6], [0.26, eave - 0.1, 0.7], [0.26, eave]]
    : lod === 1 ? [[0.16, 0, 0.5], [0.16, 0.9], [0, 1.3, 0.8], [0, eave - 0.9], [0.24, eave]] : [[0.1, 0, 0.5], [0.1, eave]];
  skin(mb, 'plaster', moulded(plan, profile), { color, wear });

  // The recesses between the stacks: gilded pots on the ledge, dark square niches behind them, a small lion on a block in every middle.
  const recess = (edge, y, wall, height) => {
    if (lod > 0) return;
    const [x, z] = [0, 1].map((k) => Math.max(...edge.map((p) => p[k])));
    if (painted) for (const s of [1, -1]) for (const t of [-0.84, -0.42, 0.42, 0.84]) for (const [px, pz] of [[t * x, s * (z - 0.13)], [s * (x - 0.13), t * z]]) {
      mb.within(at(px * (Math.abs(t) > 0.8 ? 0.97 : 1), y, pz), () => mb.lathe('plaster', [[0.08, 0], [0.15, 0.14], [0.06, 0.27], [0, 0.34]], 6, { smooth: true, color: GOLD }));
    }
    onEdges(mb, wall, y, true, (half) => {
      const n = Math.floor((2 * half) / 0.8);
      for (let k = 0; k < n; k++) {
        const c = ((k + 0.5) / n) * 2 * half - half;
        mb.quad('plaster', [c - 0.1, 0.03, 0.006], [c + 0.1, 0.03, 0.006], [c + 0.1, height * 0.9, 0.006], [c - 0.1, height * 0.9, 0.006], { color: DARK, ao: 0.3 });
      }
    });
    for (const [sx, sz] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
      const reach = (sz ? z : x) - 0.1;
      mb.within([sz, 0, sx, sx * reach, 0, 1, 0, y, -sx, 0, sz, sz * reach], () => {
        mb.box('plaster', -0.26, -0.3, -0.5, 0.26, height * 0.8, 0.2, { faces: 'xXyz', color });
        mb.within([0.42, 0, 0, 0, 0, 0.42, 0, height * 0.8, 0, 0, 0.42, -0.1], () => roofLion(mb, { color: painted ? undefined : 0xe9e6df }));
      });
    }
  };
  const eaves = lod === 2 ? rect((w + 0.45) * 0.97, (d + 0.45) * 0.97) : rathaRing(w + 0.45, d + 0.45, [[0.6, 0], [1, 0.3]]);
  const { y } = slabRoof(mb, { ring: eaves, y: eave, height: roof - eave, stacks: tiers, top: topShare, soffit: 0.88, lod, material: 'plaster', color, wear, neck: 0.14, slab: { gap: 0.16, edge: 0.55 }, lift: lod ? 0 : 0.045, points: 0.5, column: Infinity, joints: false, onLedge: recess });
  bellCrown(mb, { y, top: GUNDICHA.gateTop, radius, lod, color, wear });

  mb.within(at(0, 0, d), () => {
    mb.box('stone_khondalite', -STEP.halfWidth, 0, -0.2, STEP.halfWidth, STEP.height / 2, STEP.depth, { faces: 'xXyz' });
    mb.box('stone_khondalite', -STEP.halfWidth, STEP.height / 2, -0.2, STEP.halfWidth, STEP.height, STEP.depth / 2, { faces: 'xXyz' });
    if (lod === 2) {
      // The front in its mean colours.
      const field = (half, y0, y1, z, tint) => mb.quad('plaster', [-half, y0, z], [half, y0, z], [half, y1, z], [-half, y1, z], { color: tint });
      if (painted) field(2.5, STEP.height, eave - 1.15, 0.24, 0x9a7d66);
      if (painted) field(2.5, eave - 1.15, eave, 0.24, 0x6a5248);
      field(doorHalf, STEP.height, doorHeight, 0.3, painted ? GOLD : 0x8a5a3c);
      return;
    }
    const door = { h: doorHalf, y0: STEP.height, y1: doorHeight, lod };
    if (painted) portal(mb, { ...door, top: eave });
    else plainDoor(mb, door);
    for (const s of [1, -1]) {
      const x = s * PLINTH.at;
      const z = PLINTH.halfZ + 0.1;
      const levels = moulded(rect(PLINTH.halfX - 0.08, PLINTH.halfZ - 0.08, x, z), [[0.08, 0, 0.6], [0.08, 0.2], [0, 0.26, 0.8], [0, PLINTH.height - 0.18], [0.08, PLINTH.height - 0.12, 0.8], [0.08, PLINTH.height]]);
      skin(mb, 'plaster', levels, { color: painted ? 0xb9564a : 0xd8c8a4 });
      mb.cap('plaster', [levels.at(-1).ring], PLINTH.height, { color: painted ? 0xb9564a : 0xd8c8a4 });
      const k = PLINTH.scale;
      mb.within([k, 0, 0, x, 0, k, 0, PLINTH.height, 0, 0, k, z], () => guardian(mb, 'lion', lod, painted ? { body: 0xbfd2ea } : {}));
    }
  });
}

/** Broad smooth bell that widens to a sharp rim, a dome with two red lines around a low cushion, a pot with a pointed lid. */
function bellCrown(mb, { y, top, radius, lod, color, wear }) {
  const row = ([s, t, ao, soil, sharp]) => [s * radius, y + t * (top - y), ao, soil, sharp];
  if (lod === 2) return mb.lathe('plaster', [[0.8, 0], [1, 0.22], [0.76, 0.28], [0.58, 0.48], [0.18, 0.65], [0.23, 0.78], [0, 1]].map((p) => row(p).slice(0, 2)), 8, { color, smooth: true });
  const part = (rows, paint = color) => turned(mb, 'plaster', rows.map(row), { segments: lod ? 14 : 24, color: paint, wear });
  part([[0.8, 0, 0.5, 0.5], [0.89, 0.1, 0.7, 0.3], [1, 0.21, 0.85, 0.2], [1, 0.245, 1, 0.3, true], [0.78, 0.262, 0.8, 0.5, true], [0.73, 0.35, 1, 0.2]]);
  part([[0.73, 0.35], [0.745, 0.355], [0.735, 0.38], [0.7, 0.383]], RED);
  part([[0.71, 0.382, 1, 0.3], [0.62, 0.435, 0.9, 0.2], [0.57, 0.445, 0.5, 0.4], [0.61, 0.49], [0.59, 0.545], [0.52, 0.572, 0.9, 0.2]]);
  part([[0.52, 0.57], [0.53, 0.575], [0.51, 0.597], [0.47, 0.6]], RED);
  part([[0.48, 0.599, 1, 0.3], [0.32, 0.635], [0.17, 0.652, 0.6, 0.3], [0.2, 0.7, 0.9], [0.225, 0.765], [0.25, 0.8, 1, 0, true], [0.13, 0.86], [0.06, 0.94], [0, 1]]);
}

/** Leaves of a shut double door from y0 to y1, their face at z. */
function leaves(mb, { h, y0, y1, z, lod, color }) {
  mb.quad('interior_dark', [-0.012, y0, z - 0.04], [0.012, y0, z - 0.04], [0.012, y1, z - 0.04], [-0.012, y1, z - 0.04], {});
  for (const s of [1, -1]) {
    const [x0, x1] = s > 0 ? [0.012, h] : [-h, -0.012];
    mb.box('wood_painted', x0, y0, z - 0.05, x1, y1, z, { faces: s > 0 ? 'Xz' : 'xz', color, ao: 0.85 });
    // Square panels, one inside the other.
    const rows = 3;
    for (let r = 0; lod === 0 && r < rows; r++) {
      const [cx, cy] = [(x0 + x1) / 2, y0 + ((r + 0.5) * (y1 - y0)) / rows];
      for (const [k, out, dark] of [[0.44, 0.004, true], [0.37, 0.03], [0.24, 0.034, true], [0.17, 0.045]]) {
        const [a, b] = [(x1 - x0) * k, ((y1 - y0) / rows) * k];
        if (dark) mb.quad('interior_dark', [cx - a, cy - b, z + out], [cx + a, cy - b, z + out], [cx + a, cy + b, z + out], [cx - a, cy + b, z + out], {});
        else mb.box('wood_painted', cx - a, cy - b, z, cx + a, cy + b, z + out, { faces: 'xXyYz', color });
      }
    }
  }
}

/** Shut door in a plain frame. */
function plainDoor(mb, { h, y0, y1, lod }) {
  leaves(mb, { h, y0, y1, z: 0.21, lod, color: 0x8a5a3c });
  for (const s of [1, -1]) mb.box('plaster', s > 0 ? h : -h - 0.3, y0, -0.3, s > 0 ? h + 0.3 : -h, y1 + 0.3, 0.3, { faces: 'xXyz', color: 0xe9dfc9 });
  mb.box('plaster', -h, y1, -0.3, h, y1 + 0.3, 0.3, { faces: 'yYz', color: 0xe9dfc9 });
}

/**
 * Painted front of the west gate: in a red frame up to the eave a dark row of nine small niches, below it an arch on two banded
 * pilasters around the gilded door. The bosses in the niches are plain, no figure is copied.
 */
function portal(mb, { h, y0, y1, top, lod }) {
  const c = GATE_PAINT;
  const [half, inner, spring] = [2.5, 2.28, y1 - 1.05];
  const [sill, lintel] = [top - 1.15, top - 0.28];
  const back = 0.21; // in front of the mouldings at the foot of the wall
  const both = (x0, x1, ya, yb, out, color, faces = 'xXz') => [[x0, x1], [-x1, -x0]].forEach(([a, b]) => mb.box('plaster', a, ya, 0, b, yb, out, { faces, color }));
  const across = (ya, yb, out, color, faces) => mb.box('plaster', -inner, ya, 0, inner, yb, out, { faces, color });

  leaves(mb, { h, y0, y1: spring, z: back, lod, color: GOLD });
  const arch = 1.74; // half width of the field with the arch; green panels with pale scrolls on both sides of it
  const field = (x0, x1, color) => mb.quad('plaster', [x0, spring, back], [x1, spring, back], [x1, sill, back], [x0, sill, back], { color, ao: 0.85 });
  field(-arch, arch, 0x4a6cab);
  for (const s of [1, -1]) {
    field(s > 0 ? arch : -inner, s > 0 ? inner : -arch, c.green);
    if (lod === 0) carvedStrip(mb, { a: [s * ((arch + inner) / 2) + 0.2, spring + 0.06], b: [s * ((arch + inner) / 2) + 0.2, sill - 0.06], width: 0.4, z: back + 0.012, band: 'vine', color: tintFor('stone_carved', 0x7fa58c) });
  }
  both(inner, half, y0, top, 0.38, RED);
  across(lintel, top, 0.38, OCHRE, 'Yz');
  across(sill, lintel, 0.28, DARK, 'yz');
  across(sill - 0.12, sill, 0.34, RED, 'yYz');
  if (lod === 0) mb.within(at(0, 0, 0.28), () => nineArches(mb, { half: inner - 0.05, y0: sill + 0.05, y1: lintel - 0.04, color: 0xc7a35c, ground: DARK, material: 'plaster' }));

  // Arch: a broad red band between two ochre edges.
  const n = lod === 0 ? 14 : 8;
  const curves = [[h, 1.05], [h + 0.11, 1.16], [h + 0.3, 1.36], [h + 0.38, 1.45]].map(([a, b]) => range(n + 1, (i) => [a * Math.cos((Math.PI * i) / n), spring + b * Math.sin((Math.PI * i) / n)]));
  mb.face('wood_painted', curves[0].map(([x, y]) => [x, y, back + 0.01]), { color: GOLD, ao: 0.75 });
  const depth = [back + 0.01, 0.35, 0.28, 0.35, back];
  curves.forEach((curve, k) => {
    for (let i = 0; i < n; i++) {
      const [p, q] = [curve[i], curve[i + 1]];
      if (k < 3) {
        const [r, s] = [curves[k + 1][i + 1], curves[k + 1][i]];
        mb.quad('plaster', [...p, depth[k + 1]], [...s, depth[k + 1]], [...r, depth[k + 1]], [...q, depth[k + 1]], { color: [OCHRE, RED, OCHRE][k] });
      }
      const [zIn, zOut] = [depth[k], depth[k + 1]];
      const [a, b] = zOut > zIn ? [p, q] : [q, p];
      const [front, rear] = [Math.max(zIn, zOut), Math.min(zIn, zOut)];
      mb.quad('plaster', [...a, front], [...b, front], [...b, rear], [...a, rear], { color: k === 2 ? RED : OCHRE, ao: zOut > zIn ? 0.7 : 0.9 });
    }
  });

  // Jambs and pilasters, painted in bands.
  both(h, h + 0.1, y0, spring, 0.35, RED);
  const [x0, x1] = [h + 0.1, inner];
  const bands = [[0.75, 0.38, RED, 'petals'], [1.45, 0.33, OCHRE, 'panels'], [1.95, 0.33, c.blueDeep, 'vine'], [2.5, 0.33, c.green, 'panels'], [spring - 0.28, 0.33, RED, 'arches'], [spring, 0.38, c.pink, null]];
  let from = y0;
  bands.forEach(([to, out, color, band], k) => {
    both(x0, x1, from, to, out, color, k === 5 ? 'Yyz' : k ? 'z' : 'yz');
    if (lod === 0 && band) for (const s of [1, -1]) carvedStrip(mb, { a: [s > 0 ? x0 + 0.05 : -x1 + 0.05, from + 0.05], b: [s > 0 ? x1 - 0.05 : -x0 - 0.05, from + 0.05], width: to - from - 0.1, z: out + 0.006, band, color: tintFor('stone_carved', color) });
    from = to;
  });
}
