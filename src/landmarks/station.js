// Puri railway station as a building site: a simplified mass on the mapped outline, not the finished design and not a portrait
// of what stands there. What is known is listed under rests(); everything else is modelled.

import { withWinding } from '../shared/polygon.js';
import { axisTowards, clamp, dist, Frame, isRing, moulded, offsetLine, range, rect, skin } from './geom.js';
import { BOARD, board, kalasha, lettering, PAINT, pidhaRoof } from './ornament.js';

const FLOOR = 4.0; // m per storey, four storeys; modelled
const WING = 17; // top of the parapet; modelled, in the proportion of a photograph
const CENTRE = 19.4;
const RIDGE = 22.0;
const OCHRE = 0xd7a35a;
const CREAM = 0xf1e8d3;
const WALL = 0xe8d8b8;
const PORCH = Object.freeze({ halfWidth: 7.5, depth: 6.5, column: 0.55, beam: 6.2, top: 7.2 });
const PILASTER = 0.15; // how far they stand out from the wall: people pass it on the steps to the platforms, half a body away
const SITE = Object.freeze({ beyond: 0.6, depth: 2.6, height: 2.2 }); // sheet metal round the foot of a scaffolding
const SHEET = 0.03; // half its thickness, with the folds

export function buildStation(work) {
  const { landmark, lod, mb } = work;
  const mapped = isRing(landmark.rings?.[0]);
  const ring = withWinding(mapped ? landmark.rings[0] : rect(61, 14, landmark.x, landmark.z));
  const y = work.ground(landmark.x, landmark.z);
  // The longest edge faces the tracks; the street front is opposite.
  const edges = ring.map((p, i) => ({ p, q: ring[(i + 1) % ring.length] })).map((e) => ({ ...e, l: dist(e.p, e.q) }));
  const tracks = edges.reduce((a, b) => (b.l > a.l ? b : a));
  const [fx, fz] = axisTowards(ring, [-(tracks.q[1] - tracks.p[1]) / tracks.l, (tracks.q[0] - tracks.p[0]) / tracks.l]);
  const middle = [(tracks.p[0] + tracks.q[0]) / 2, (tracks.p[1] + tracks.q[1]) / 2];
  const frame = new Frame(middle[0], middle[1], fx, fz); // origin on the track side, +z towards the town
  const local = ring.map((p) => frame.in(p));

  const wall = lod === 0 ? [[0.12, 0, 0.55], [0.12, 0.7], [0, 0.78, 0.85], [0, WING - 1.3], [0.3, WING - 1.2, 0.7], [0.3, WING - 0.95], [0.05, WING - 0.85], [0.05, WING]] : [[0, 0, 0.55], [0, WING - 1.2], [0.25, WING - 1], [0.05, WING]];
  const levels = moulded(ring, lod === 2 ? [[0, 0, 0.6], [0, WING]] : wall, { y });
  skin(mb, 'plaster', levels, { color: WALL });
  if (lod === 2) mb.cap('roof_terrace', [ring], y + WING, {});
  else {
    const [rim, inner] = [levels.at(-1).ring, offsetLine(ring, -0.25)];
    mb.cap('plaster', [rim, inner.slice().reverse()], y + WING, { color: CREAM });
    mb.walls('plaster', inner.slice().reverse(), y + WING - 0.9, y + WING, { color: CREAM });
    mb.cap('roof_terrace', [inner], y + WING - 0.9, {});
  }
  work.solid('building', ring, y, y + WING);


  // Middle of the front: taller block, hipped roof, small dome, porch on four columns.
  const front = middleFront(local);
  const centre = frame.at(front.x, front.z);
  // Only the single mapped street edge spanning the central projection qualifies.
  const facade = mapped && landmark.id === 'puri-station' && edges.find(({ p, q }) => {
    const [r, rz] = centre.in(p);
    const [l, lz] = centre.in(q);
    return Math.abs(r - front.half) < 0.05 && Math.abs(l + front.half) < 0.05 &&
      Math.max(Math.abs(rz), Math.abs(lz)) < 0.08;
  });
  if (lod < 2) edges.forEach((e) => bays(mb, e, y, lod, e === facade));
  mb.within(centre.matrix(y), () => {
    centrepiece(mb, front, lod, work.faces['place:puri'], !!facade);
    if (facade) streetFront(mb, front.half, lod === 2);
  });
  work.solid('centre', rect(front.half, front.depth / 2, 0, -front.depth / 2), y + WING, y + CENTRE, centre);
  for (const x of [-1, -0.34, 0.34, 1]) work.solid('porch-column', rect(PORCH.column, PORCH.column, x * (PORCH.halfWidth - PORCH.column), PORCH.depth - PORCH.column), y, y + PORCH.beam, centre);
  work.solid('porch-roof', rect(PORCH.halfWidth, PORCH.depth / 2, 0, PORCH.depth / 2), y + PORCH.beam, y + PORCH.top, centre);

  // Scaffolding on the two ends of the front, which were unfinished when last photographed.
  for (const s of [1, -1]) {
    const end = endFront(local, s);
    if (!end) continue;
    const face = frame.at(end.x, end.z);
    if (lod < 2) mb.within(face.matrix(y), () => scaffold(mb, end.half, lod));
    work.solid('hoarding', rect(end.half + SITE.beyond + SHEET, SITE.depth / 2 + SHEET, 0, SITE.depth / 2), y, y + SITE.height, face);
    mb.within(face.matrix(y), () => siteFence(mb, end.half, lod));
  }

  const stand = centre.at(-(PORCH.halfWidth + 2.2), 2.4);
  mb.within(stand.matrix(y), () => board(mb, lod));
  work.solid('notice-board', rect(BOARD.width / 2, BOARD.depth / 2 + 0.05, 0, -BOARD.depth / 2 - 0.05), y, y + BOARD.foot + BOARD.height, stand);
  work.notice('station', stand.x, y + BOARD.foot + BOARD.height / 2, stand.z, stand.yaw);
  const [sx, sz] = centre.out([0, 0.3]);
  work.label({ en: 'PURI', or: 'ପୁରୀ' }, sx, y + WING + 0.9, sz, 'sign', { yaw: centre.yaw, width: 6.8, height: 2.1, src: 'published', orStatus: 'as published by the district administration' });
  const [lx, lz] = centre.out([0, PORCH.depth]);
  work.label({ en: `${landmark.name?.en ?? 'Puri'} railway station`, ...(landmark.name?.or && { or: landmark.name.or }) }, lx, y + 8.5, lz, 'landmark', { src: landmark.src });

  work.rests('outline', mapped ? 'osm' : 'modelled', 'may be that of the building before the reconstruction');
  work.rests('state: under reconstruction, reported 78 % complete on 22 October 2026', 'published');
  work.rests('four storeys, ochre pilasters, taller middle with a hipped roof, porch with a stepped roof, scaffolding', 'derived', 'one photograph of September 2026; proportions only');
  work.rests('all heights, number of bays, hoarding, notice', 'modelled');
}

/** The projection in the middle of the front, or a stretch of the front where there is none. */
function middleFront(local) {
  const deep = local.filter(([x, z]) => Math.abs(x) < 22 && z > 4);
  if (deep.length < 2) return { x: 0, z: Math.max(...local.map(([, z]) => z)), half: 11, depth: 12 };
  const z = Math.max(...deep.map((p) => p[1]));
  const at = deep.filter((p) => p[1] > z - 1).map((p) => p[0]);
  const back = Math.min(...deep.map((p) => p[1]));
  return { x: (Math.min(...at) + Math.max(...at)) / 2, z, half: Math.max(8, (Math.max(...at) - Math.min(...at)) / 2), depth: Math.max(10, z - back) };
}

/** The part of the front that reaches furthest at one end. */
function endFront(local, side) {
  const end = local.filter(([x]) => x * side > 25);
  const z = Math.max(...end.map((p) => p[1]));
  if (z < 12) return null;
  const at = end.filter((p) => p[1] > z - 1.5).map((p) => p[0]);
  return at.length < 2 ? null : { x: (Math.min(...at) + Math.max(...at)) / 2, z, half: (Math.max(...at) - Math.min(...at)) / 2 };
}

/** Pilasters, storey bands and windows along one edge of the outline. */
function bays(mb, { p, q, l }, y, lod, central) {
  const n = Math.max(1, Math.round((l - 1) / 5.8));
  if (l < 4) return;
  const [tx, tz] = [(q[0] - p[0]) / l, (q[1] - p[1]) / l];
  mb.push([-tx, 0, tz, (p[0] + q[0]) / 2, 0, 1, 0, y, -tz, 0, -tx, (p[1] + q[1]) / 2]);
  // Keep the window surrounds inside the new jambs. The outer piers replace
  // the two generic full-height strips, including their ground-floor collars.
  const inset = central ? l / 2 * PIER_SHARE : 0.4;
  const u = (l - 2 * inset) / n;
  for (let k = 0; k <= n; k++) {
    if (central && (k === 0 || k === n)) continue;
    const x = -l / 2 + inset + k * u;
    mb.box('plaster', x - 0.4, 0, 0, x + 0.4, WING - 1.2, PILASTER, { faces: 'xXz', color: OCHRE });
    if (lod === 0) for (const h of [1.1, 5.2, 9.2, 13.2]) mb.box('plaster', x - 0.44, h, 0, x + 0.44, h + 0.28, PILASTER + 0.04, { faces: 'xXyYz', color: CREAM });
  }
  for (let f = 1; f < 4; f++) mb.box('plaster', -l / 2, f * FLOOR - 0.18, 0, l / 2, f * FLOOR + 0.14, 0.1, { faces: 'yYz', color: CREAM });
  for (let k = 0; k < n; k++) {
    const x = -l / 2 + inset + (k + 0.5) * u;
    const w = clamp(u / 2 - 1.0, 0.5, 1.7);
    for (let f = 0; f < 4; f++) {
      const [y0, y1] = f ? [f * FLOOR + 0.95, f * FLOOR + 3.05] : [0.12, 3.1];
      mb.quad(f ? 'glass' : 'shutter', [x - w, y0, 0.02], [x + w, y0, 0.02], [x + w, y1, 0.02], [x - w, y1, 0.02], { color: f ? undefined : 0x9b8f7a, ao: 0.8 });
      if (lod) continue;
      mb.box('plaster', x - w - 0.14, y1, 0, x + w + 0.14, y1 + 0.2, 0.3, { faces: 'xXyYz', color: CREAM });
      if (f) {
        mb.box('plaster', x - w - 0.08, y0 - 0.14, 0, x + w + 0.08, y0, 0.16, { faces: 'xXyYz', color: CREAM });
        mb.box('metal_painted', x - 0.04, y0, 0.02, x + 0.04, y1, 0.07, { faces: 'xXz', color: 0x6d5a45 });
      }
    }
  }
  mb.pop();
}

// 25 Sep 2026 street view, P134 R2 envelope proportions. Relief is modelled.
// Keep the opaque native shell. Recess the grey face relative to the pier,
// never behind the shell or inside its solid as in the detached study.
const PIER_SHARE = 2.08 / 11.36;
const FASCIA = 0.43;

function streetFront(mb, half, far) {
  const clear = half * (1 - PIER_SHARE);
  const stop = 3.3;
  const head = CENTRE - 0.5;
  for (const [a, b] of [[-half, -clear], [clear, half]]) {
    mb.box('plaster', a, 0, -0.09, b, stop, PILASTER, { faces: far ? 'z' : 'xXz', color: 0x6a686b });
    mb.box('plaster', a, stop, -0.09, b, head, 0.5, { faces: far ? (a < 0 ? 'Xyz' : 'xyz') : 'xXyz', color: OCHRE });
    mb.quad('plaster', [a, stop, PILASTER], [b, stop, PILASTER], [b, stop, 0.5], [a, stop, 0.5], { color: 0x8f8982 });
  }
  // Continuous pale lip, grey band and ochre fascia. Return the lower
  // edge to the band so the panel has no open strip when seen from below.
  mb.box('plaster', -clear, 15.6, 0, clear, 15.9, 0.48, { faces: 'yYz', color: CREAM });
  mb.box('plaster', -clear, 15.9, 0, clear, 16.5, 0.37, { faces: 'z', color: 0x9f9e9f });
  mb.box('plaster', -clear, 16.5, 0, clear, head, FASCIA, { faces: 'yz', color: OCHRE });
  mb.quad('plaster', [-clear, 16.5, 0.37], [clear, 16.5, 0.37],
    [clear, 16.5, FASCIA], [-clear, 16.5, FASCIA], { color: OCHRE });
}

// September 2026 silhouette study. All dimensions are model choices.
// The crown retreats less on the street side. Preserve the original soffit
// perimeter and give the cap a broad, fully supported landing.
function steppedCrown(mb, half, depth, lod) {
  const width = half + 0.9;
  const courses = lod === 0 ? 9 : 6;
  const landing = CENTRE + 3.8;
  const stone = 0xd6d3c6;
  const ring = (t) => {
    const street = 0.9 - 2.2 * t;
    const rear = -depth - 0.9 + 3.7 * t;
    return rect(width * (1 - 0.37 * t), (street - rear) / 2, 0, (street + rear) / 2);
  };
  const levels = [{ ring: ring(0), y: CENTRE, ao: 0.78 }];
  for (let i = 0; i < courses; i++) {
    const y = CENTRE + (landing - CENTRE) * (i + 1) / courses;
    // A dark inset throat under each projecting pale edge.
    const lip = ring((i + 1) / courses);
    if (lod === 0) levels.push({ ring: ring((i + 1.26) / courses), y: y - 0.15, ao: 0.48 });
    levels.push(
      { ring: lip, y: y - 0.12, ao: lod === 0 ? 0.78 : 0.52 },
      { ring: lip, y, ao: 1 },
    );
  }
  skin(mb, 'plaster', levels, { color: stone });
  mb.cap('plaster', [ring(0)], CENTRE, { up: false, color: CREAM, ao: 0.5 });
  mb.cap('plaster', [ring(1)], landing, { color: stone });

  const radius = Math.min(3.3, (depth - 4.1) / 2 - 0.12);
  const axis = -1.42 - radius;
  mb.within([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, axis], () => {
    const seat = landing + 2.85;
    const profile = [[radius, landing], [radius, landing + 0.22],
      [0.88 * radius, landing + 1.05], [0.64 * radius, landing + 1.98],
      [0.36 * radius, landing + 2.61], [0.34 * 0.82, seat]];
    mb.lathe('plaster', profile, lod === 0 ? 18 : 10, { smooth: true, color: stone });
    kalasha(mb, 'plaster', seat, seat + 2.85, 0.82, lod, stone);
  });
}

function hippedCrown(mb, half, depth, lod) {
  // Hipped roof and a small dome.
  const [eave, ridge] = [half + 0.9, half * 0.42];
  const [z0, z1] = [-depth - 0.9, 0.9];
  const mid = (z0 + z1) / 2;
  const cover = { color: 0x9fb0a0 };
  mb.quad('roof_tile', [-eave, CENTRE, z1], [eave, CENTRE, z1], [ridge, RIDGE, mid], [-ridge, RIDGE, mid], cover);
  mb.quad('roof_tile', [eave, CENTRE, z0], [-eave, CENTRE, z0], [-ridge, RIDGE, mid], [ridge, RIDGE, mid], cover);
  mb.face('roof_tile', [[eave, CENTRE, z1], [eave, CENTRE, z0], [ridge, RIDGE, mid]], cover);
  mb.face('roof_tile', [[-eave, CENTRE, z0], [-eave, CENTRE, z1], [-ridge, RIDGE, mid]], cover);
  mb.face('plaster', [[-eave, CENTRE, z0], [eave, CENTRE, z0], [eave, CENTRE, z1], [-eave, CENTRE, z1]], { color: CREAM, ao: 0.5 });
  mb.within([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, mid], () => {
    const r = 1.5;
    mb.lathe('plaster', [[r, RIDGE - 0.6], [r, RIDGE + 0.1], ...range(5, (i) => [Math.cos((i * Math.PI) / 10) * r * 0.95, RIDGE + 0.1 + Math.sin((i * Math.PI) / 10) * r * 0.75]), [0, RIDGE + 0.1 + r * 0.76]], [16, 10, 6][lod], { smooth: true, color: CREAM });
    kalasha(mb, 'plaster', RIDGE + 1.15, RIDGE + 1.9, 0.22, lod, CREAM);
  });
}

function centrepiece(mb, { half, depth }, lod, name, central) {
  const at = (r) => rect(half + r, depth / 2 + r, 0, -depth / 2);
  const wall = [[0.02, WING - 1.2, 0.8], [0.02, CENTRE - 0.5], [0.4, CENTRE - 0.35, 0.7], [0.4, CENTRE]];
  skin(mb, 'plaster', wall.map(([d, y, ao]) => ({ ring: at(d), y, ao })), { color: OCHRE });
  if (central && lod < 2) {
    steppedCrown(mb, half, depth, lod);
  } else {
    hippedCrown(mb, half, depth, lod);
  }

  // Porch on four columns under a white stepped roof.
  const { halfWidth: w, depth: d, column: c, beam, top } = PORCH;
  if (lod < 2) {
    // Field for the name of the station above the windows of the middle block.
    const field = { half: 3.4, y0: WING - 0.2, y1: WING + 1.9, z: central ? FASCIA : 0.26 };
    if (!central) mb.box('plaster', -field.half, field.y0, 0, field.half, field.y1, field.z, { faces: 'xXyYz', color: name?.style.board ?? 0x35506a });
    lettering(mb, name, field);
  }
  for (const x of [-1, -0.34, 0.34, 1]) {
    const cx = x * (w - c);
    const cz = d - c;
    const shaft = lod === 0 ? [[c, 0, 0.6], [c, 0.9], [c * 0.8, 1.0, 0.8], [c * 0.8, beam - 0.7], [c, beam - 0.5], [c, beam]] : [[c * 0.9, 0, 0.6], [c * 0.9, beam]];
    skin(mb, 'plaster', shaft.map(([r, y, ao]) => ({ ring: rect(r, r, cx, cz), y, ao })), { color: OCHRE });
  }
  mb.box('plaster', -w, beam, 0, w, top, d, { faces: 'xXYz', color: CREAM });
  const roof = pidhaRoof(mb, { ring: rect(w + 0.5, d / 2 + 0.5, 0, d / 2), cz: d / 2, y: top, height: 2.4, stacks: [4], top: 0.3, soffit: 0.84, lod, color: PAINT.limewash });
  mb.within([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, d / 2], () => kalasha(mb, 'temple_limewash', roof.y, roof.y + 1.3, 0.4, lod, PAINT.limewash));
}

/** Sheet metal in front of a wall 2 `half` wide, closed at its ends, so that nobody walks into the scaffolding behind it. */
function siteFence(mb, half, lod) {
  const [end, front, h] = [half + SITE.beyond, SITE.depth, SITE.height];
  const color = 0x7f97a8;
  mb.box('metal_sheet', -end - SHEET, 0, front - SHEET, end + SHEET, h, front + SHEET, { faces: 'xXyzZ', color });
  if (lod === 2) return;
  for (const s of [-1, 1]) {
    mb.box('metal_sheet', s * end - SHEET, 0, 0, s * end + SHEET, h, front - SHEET, { faces: 'xXy', color });
    mb.box('metal_sheet', Math.min(s * half, s * end) - SHEET, 0, -SHEET, Math.max(s * half, s * end) + SHEET, h, SHEET, { faces: 'xXyzZ', color });
  }
}

/** Tubular scaffolding in front of a wall. */
function scaffold(mb, half, lod) {
  const [z0, z1] = [0.5, 1.7];
  const height = WING + 1.5;
  const step = lod === 0 ? 2.4 : 4.8;
  const n = Math.max(2, Math.round((2 * half) / step));
  const pipe = { color: 0x8d8f8a };
  const r = lod === 0 ? 0.03 : 0.045;
  const sides = lod === 0 ? 5 : 3;
  for (let i = 0; i <= n; i++) {
    const x = -half + (2 * half * i) / n;
    for (const z of [z0, z1]) mb.tube('metal_painted', [[x, 0, z], [x, height, z]], r, sides, pipe);
  }
  const lifts = Math.floor(height / (lod === 0 ? 2 : 4));
  for (let k = 1; k <= lifts; k++) {
    const h = (k * height) / (lifts + 0.4);
    for (const z of [z0, z1]) mb.tube('metal_painted', [[-half - 0.3, h, z], [half + 0.3, h, z]], r, sides, pipe);
    if (lod === 0 && k % 2 === 0) mb.box('wood', -half, h + 0.04, z0 + 0.1, half, h + 0.09, z1 - 0.1, { color: 0xc8b28a });
  }
}

