// Mapped walls, fences, railings and hedges that belong to no landmark. Their course is mapped, height and look are MODELLED
// unless the map gives a height.

import { MeshBuilder, placement } from '../shared/mesh_builder.js';
import { Rng } from '../shared/rng.js';
import { rail, solidLine } from './runs.js';
import { groundOf } from './site.js';

/** height in metres where the map has none, half the thickness, metres between posts or pillars */
const KINDS = Object.freeze({
  wall: { height: 1.8, half: 0.1, pitch: 3 },
  retaining_wall: { height: 1, half: 0.15, pitch: 4 },
  fence: { height: 1.4, half: 0.04, pitch: 2.5 },
  railing: { height: 1.1, half: 0.03, pitch: 2 },
  hedge: { height: 1.1, half: 0.3, pitch: 4 },
  gate: { height: 1.8, half: 0.04, pitch: 1.6 },
});
const STEEL_KINDS = new Set(['fence', 'railing', 'gate']);
const LIMEWASH = [0xe9dfc8, 0xe4d3b4, 0xdcd8cc, 0xe8cfae];
const STEEL = [0x3d5a4c, 0x46545e, 0x6b6e70];

/** @returns {{parts: any[], colliders: any[], instances: any[], labels: any[]}} */
export function buildBarrier(barrier, ctx) {
  const kind = KINDS[barrier.kind] ? barrier.kind : 'wall';
  const { half, pitch } = KINDS[kind];
  const height = barrier.height > 0 ? barrier.height : KINDS[kind].height;
  const rng = new Rng('barrier', barrier.id);
  const mb = ctx.lod === 2 && STEEL_KINDS.has(kind) ? null : new MeshBuilder(); // thin bars are not seen from afar
  const out = { mb, lod: ctx.lod, colliders: [] };
  const ground = groundOf(ctx.terrain);
  const color = rng.pick(STEEL_KINDS.has(kind) ? STEEL : LIMEWASH);
  const line = barrier.closed ? [...barrier.line, barrier.line[0]] : barrier.line;
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length < 1e-3) continue;
    const [ux, uz] = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
    const at = (s) => [a[0] + ux * s, a[1] + uz * s];
    const n = Math.max(1, Math.round(length / pitch));
    const foot = Array.from({ length: n + 1 }, (_, k) => ground(...at((length * k) / n)));
    solidLine(out, at, length, foot, foot, height, `barrier:${barrier.kind}`, half);
    if (mb) DRAW[kind](mb, { at, length, n, foot, height, half, yaw: Math.atan2(-uz, ux), side: [uz, -ux], color, lod: ctx.lod, last: !barrier.closed && i + 1 === line.length });
  }
  return { parts: mb?.build() ?? [], colliders: out.colliders, instances: [], labels: [] };
}

/** Solid band from post to post that follows the ground, longer by its own thickness at both ends. */
function band(mb, material, { at, length, n, foot, height, half, side: [nx, nz] }, { color, grow = 0, from = -0.3, to = height }) {
  const w = half + grow;
  for (let k = 0; k < n; k++) {
    const s0 = k === 0 ? -w : (length * k) / n;
    const s1 = k + 1 === n ? length + w : (length * (k + 1)) / n;
    const [p, q] = [at(s0), at(s1)];
    const v = ([x, z], y, side) => [x + nx * w * side, y, z + nz * w * side];
    const [p0, p1, q0, q1] = [foot[k] + from, foot[k] + to, foot[k + 1] + from, foot[k + 1] + to];
    const uv = (y0, y1, y2, y3, flip) => [[flip ? -s1 : s0, y0], [flip ? -s0 : s1, y1], [flip ? -s0 : s1, y2], [flip ? -s1 : s0, y3]];
    const shade = [0.7, 0.7, 1, 1];
    mb.quad(material, v(q, q0, 1), v(p, p0, 1), v(p, p1, 1), v(q, q1, 1), { color, aos: shade, uv: uv(from, from, to, to, true) });
    mb.quad(material, v(p, p0, -1), v(q, q0, -1), v(q, q1, -1), v(p, p1, -1), { color, aos: shade, uv: uv(from, from, to, to, false) });
    mb.quad(material, v(p, p1, -1), v(q, q1, -1), v(q, q1, 1), v(p, p1, 1), { color });
    if (k === 0) mb.quad(material, v(p, p0, 1), v(p, p0, -1), v(p, p1, -1), v(p, p1, 1), { color });
    if (k + 1 === n) mb.quad(material, v(q, q0, -1), v(q, q0, 1), v(q, q1, 1), v(q, q1, -1), { color });
  }
}

const posts = (o, put) => {
  for (let k = 0; k < o.n + (o.last ? 1 : 0); k++) put(o.at((o.length * k) / o.n), o.foot[k]);
};

function masonry(mb, o) {
  const plaster = o.lod === 0 ? 'plaster_stained' : 'plaster';
  band(mb, plaster, o, { color: o.color });
  if (o.lod === 2) return;
  band(mb, 'concrete', o, { grow: 0.03, from: o.height, to: o.height + 0.05 });
  if (o.lod === 0) posts(o, ([x, z], y) => mb.within(placement(x, y, z, o.yaw), () => mb.box(plaster, -0.14, -0.3, -0.14, 0.14, o.height + 0.12, 0.14, { color: o.color, faces: 'xXzZy' })));
}

function railing(mb, o) {
  const { at, length, n, foot, height, half, color, lod, side } = o;
  const thin = [side[0] * 0.014, side[1] * 0.014];
  posts(o, ([x, z], y) => mb.within(placement(x, y, z, o.yaw), () => mb.box('metal_painted', -half, -0.2, -half, half, height, half, { color, faces: 'xXzZy' })));
  for (let k = 0; k < n; k++) {
    const [s0, s1] = [(length * k) / n, (length * (k + 1)) / n];
    for (const r of lod === 0 ? [0.12, height * 0.5, height - 0.06] : [height * 0.5, height - 0.06]) {
      rail(mb, 'metal_painted', at(s0), foot[k] + r, at(s1), foot[k + 1] + r, thin, 0.022, color, lod);
    }
    if (lod > 0) continue;
    const bars = Math.max(1, Math.round((s1 - s0) / 0.14));
    for (let i = 1; i < bars; i++) {
      const [x, z] = at(s0 + ((s1 - s0) * i) / bars);
      const y = foot[k] + ((foot[k + 1] - foot[k]) * i) / bars;
      mb.within(placement(x, y, z, o.yaw), () => mb.box('metal_painted', -0.008, 0.12, -0.008, 0.008, height - 0.06, 0.008, { color, faces: 'xXzZ' }));
    }
  }
}

const DRAW = {
  wall: masonry,
  retaining_wall: masonry,
  fence: railing,
  railing,
  gate: railing,
  hedge: (mb, o) => {
    band(mb, 'plaster', { ...o, half: o.half - 0.07, height: o.height - 0.08 }, { color: 0x36452a }); // dark inside, or one would look through
    band(mb, 'leaf', o, { color: 0x7f9a52 });
  },
};
