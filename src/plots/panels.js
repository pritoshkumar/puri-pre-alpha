// Small things of fences, gates and squares: panels between posts, leaves of gates, a globe lamp, a kerb, a bench.
//
// They become part of the quarter in which they stand (things.js), so their triangles count. Each exists in two details:
// 0 to be looked at from two metres, 1 from across the street or from farther away. A panel stands with its middle at the
// origin and runs along x; the leaf of a gate hangs at the origin and runs along +x. Painted steel is white here and takes
// its colour from where it is used.

import { MeshBuilder } from '../shared/mesh_builder.js';
import { Rng } from '../shared/rng.js';

/** Lengths of the panels between the posts of a low wall, and their height. */
export const PANELS = [1.2, 1.5, 1.8, 2.1];
export const PANEL_HEIGHT = 0.72;
export const BAMBOO = Object.freeze({ length: 2, variants: 3, tints: [0xffffff, 0xe6dccb, 0xcfc2ae, 0xf3e7c8] });
export const LEAF = Object.freeze({ length: 2, variants: 2, tints: [0xffffff, 0xe0d4c2, 0xc8b8a4] });
export const HEDGE = Object.freeze({ length: 1, variants: 3, tints: [0xffffff, 0xf2ecde, 0xe6e2dc] });
/** Clear widths of the leaves of gates, and their height. */
export const LEAVES = [0.95, 1.1, 1.2, 1.5];
export const GATE_HEIGHT = 1.52;

const STEEL = 'metal_painted';
const TAU = Math.PI * 2;

/** A strip from p to q in the plane of the panel, seen from both sides. */
function flat(mb, material, p, q, r, opts) {
  const [dx, dy] = [q[0] - p[0], q[1] - p[1]];
  const l = Math.hypot(dx, dy);
  const at = (c, k) => [c[0] + (dy / l) * r * k, c[1] - (dx / l) * r * k, c[2]];
  for (const k of [1, -1]) mb.face(material, [at(p, -k), at(p, k), at(q, k), at(q, -k)], opts);
}

/** A thin rod: three sides close by, a strip from farther away. */
function rod(mb, material, p, q, r, detail, opts = {}) {
  if (detail === 0) mb.tube(material, [p, q], r, 3, opts);
  else flat(mb, material, p, q, r * 1.3, opts);
}

/** Upright bars with spear heads. */
function bars(mb, x0, x1, y0, y1, pitch, detail, head = true) {
  const n = Math.max(1, Math.round((x1 - x0) / (pitch * [1, 2.5][detail])));
  for (let i = 1; i < n; i++) {
    const x = x0 + ((x1 - x0) * i) / n;
    rod(mb, STEEL, [x, y0, 0], [x, y1, 0], [0.009, 0.014][detail], detail);
    if (head && detail === 0) for (const k of [1, -1]) mb.face(STEEL, [[x - 0.019 * k, y1 - 0.004, 0], [x + 0.019 * k, y1 - 0.004, 0], [x, y1 + 0.08, 0]]);
  }
}

const level = (mb, x0, x1, y, h, r, detail) => mb.box(STEEL, x0, y, -r, x1, y + h, r, { faces: detail === 0 ? 'zZY' : 'zZ' });
const upright = (mb, x0, x1, y0, y1, r, detail) => mb.box(STEEL, x0, y0, -r, x1, y1, r, { faces: detail === 0 ? 'xXzZ' : 'zZ' });

/** A curl of flat steel in the plane of the panel. */
function curl(mb, x, y, r, from, to) {
  const n = 7;
  const at = (i, d) => {
    const t = i / n;
    const a = from + (to - from) * t;
    const q = r * (1 - 0.62 * t) + d;
    return [x + Math.cos(a) * q, y + Math.sin(a) * q, 0];
  };
  for (let i = 0; i < n; i++) {
    const ring = [at(i, -0.008), at(i, 0.008), at(i + 1, 0.008), at(i + 1, -0.008)];
    if (to < from) ring.reverse();
    mb.face(STEEL, ring);
    mb.face(STEEL, ring.slice().reverse());
  }
}

function panelOf(kind, length) {
  return (detail) => {
    const mb = new MeshBuilder();
    const [x0, x1] = [-length / 2, length / 2];
    const h = PANEL_HEIGHT;
    if (kind === 'jali') {
      jali(mb, x0, x1, h, detail);
      return mb.build();
    }
    level(mb, x0, x1, 0.05, 0.026, 0.012, detail);
    level(mb, x0, x1, h - 0.1, 0.026, 0.012, detail);
    if (kind === 'bars' || detail === 1) bars(mb, x0, x1, 0.02, h - 0.045, 0.115, detail);
    else {
      const n = Math.round(length / 0.4);
      bars(mb, x0, x1, 0.02, h - 0.08, length / n, detail, false);
      for (let i = 0; i < n; i++) {
        const x = x0 + (length * (i + 0.5)) / n;
        // An S of two curls between two bars.
        curl(mb, x, 0.225, 0.135, Math.PI * 0.5, Math.PI * 2.7);
        curl(mb, x, 0.47, 0.115, -Math.PI * 0.5, Math.PI * 1.7);
      }
    }
    return mb.build();
  };
}

/** Cast concrete with wheels in it, painted: a parapet and fence filling that is sold everywhere on this coast. */
function jali(mb, x0, x1, h, detail) {
  const m = 'plaster';
  const d = 0.024;
  if (detail === 1) {
    mb.box(m, x0, 0, -d, x1, h, d, { color: 0xc9c9c4, faces: 'zZY' });
    return;
  }
  const slab = (ax, ay, bx, by, faces) => mb.box(m, ax, ay, -d, bx, by, d, { faces });
  slab(x0, 0, x1, 0.045, 'zZY');
  slab(x0, h - 0.045, x1, h, 'zZyY');
  const n = Math.round((x1 - x0) / 0.62);
  const w = (x1 - x0) / n;
  const [r1, r0] = [h / 2 - 0.04, h / 2 - 0.095];
  const steps = 12;
  for (let k = 0; k < n; k++) {
    const [cx, cy] = [x0 + w * (k + 0.5), h / 2];
    const kx = Math.min(1, (w / 2 - 0.005) / r1);
    const at = (a, r) => [cx + Math.cos(a) * r * kx, cy + Math.sin(a) * r];
    for (let i = 0; i < steps; i++) {
      const [a, b] = [(i / steps) * TAU, ((i + 1) / steps) * TAU];
      const [p, q, r, s] = [at(a, r0), at(a, r1), at(b, r1), at(b, r0)];
      mb.face(m, [p, q, r, s].map(([x, y]) => [x, y, d]));
      mb.face(m, [s, r, q, p].map(([x, y]) => [x, y, -d]));
      // The thickness of the cast, seen through the opening.
      mb.face(m, [[p[0], p[1], -d], [p[0], p[1], d], [s[0], s[1], d], [s[0], s[1], -d]], { ao: 0.7 });
    }
    for (let i = 0; i < 6; i++) {
      const a = ((i + 0.5) / 6) * TAU;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      const p = (r, o) => [cx + (c * r - s * o) * kx, cy + s * r + c * o];
      const ring = [p(0.02, 0), p(r0 * 0.55, -0.032), p(r0 + 0.01, 0), p(r0 * 0.55, 0.032)];
      mb.face(m, ring.map(([x, y]) => [x, y, 0.002]), { ao: 0.9 });
      mb.face(m, ring.slice().reverse().map(([x, y]) => [x, y, -0.002]), { ao: 0.9 });
    }
    for (const side of [1, -1]) {
      const hub = Array.from({ length: 6 }, (_, i) => at((side * i * TAU) / 6, 0.055));
      mb.face(m, hub.map(([x, y]) => [x, y, d * side]));
    }
    // Upright between two wheels.
    if (k > 0) slab(cx - w / 2 - 0.015, 0.045, cx - w / 2 + 0.015, h - 0.045, 'xXzZ');
  }
}

function leafOf(kind, width) {
  return (detail) => {
    const mb = new MeshBuilder();
    const [x0, x1] = [0.012, width - 0.012];
    const [y0, y1] = [0.07, GATE_HEIGHT];
    const r = 0.019;
    if (kind === 'wood') {
      const n = detail === 0 ? Math.round(width / 0.16) : 1;
      for (let i = 0; i < n; i++) {
        const [a, b] = [x0 + ((x1 - x0) * i) / n, x0 + ((x1 - x0) * (i + 1)) / n - (detail === 0 ? 0.006 : 0)];
        mb.box('wood_painted', a, y0, -0.013, b, y1 - 0.04 + (detail === 0 ? ((i * 37) % 5) * 0.012 : 0), 0.013, { faces: detail === 0 ? 'xXzZ' : 'zZ', ao: 0.95 });
      }
      if (detail === 0) for (const y of [0.24, 1.18]) mb.box('wood_painted', x0, y, 0.013, x1, y + 0.1, 0.038, { faces: 'yYz' });
      return mb.build();
    }
    if (kind === 'bamboo') {
      const rng = new Rng('bamboo-gate', width);
      const n = Math.round(width / [0.09, 0.22][detail]);
      for (let i = 0; i <= n; i++) stake(mb, x0 + ((x1 - x0) * i) / n, 0.05, GATE_HEIGHT + rng.range(-0.11, 0.05), rng.range(0.013, 0.019) * [1, 1.7][detail], detail, rng);
      for (const y of [0.3, 1.16]) rod(mb, 'wood', [x0, y, 0.03], [x1, y + 0.02, 0.03], 0.018, detail, { color: YELLOW[1] });
      if (detail === 0) rod(mb, 'wood', [x0, 0.3, 0.05], [x1, 1.17, 0.05], 0.015, detail, { color: YELLOW[1] });
      return mb.build();
    }
    // Frame of square tube.
    const [a, b] = [x0 + 2 * r, x1 - 2 * r];
    upright(mb, x0, a, y0, y1, r, detail);
    upright(mb, b, x1, y0, y1, r, detail);
    for (const y of [y0, 0.94, y1 - 2 * r - 0.04]) level(mb, a, b, y, 2 * r, r, detail);
    if (kind === 'sheet') {
      const [low, high] = [y0 + 2 * r, 0.94];
      for (const k of [1, -1]) {
        const [p, q] = k > 0 ? [a, b] : [b, a];
        mb.quad(STEEL, [p, low, 0.004 * k], [q, low, 0.004 * k], [q, high, 0.004 * k], [p, high, 0.004 * k], { color: 0xf2f2f2, aos: [0.8, 0.8, 1, 1] });
      }
      // Pressed ribs across the sheet.
      if (detail === 0) for (const y of [0.33, 0.52, 0.71]) mb.box(STEEL, a + 0.05, y, -0.012, b - 0.05, y + 0.022, 0.012, { faces: 'YzZ' });
      bars(mb, a, b, 0.94 + 2 * r, y1 - 0.02, 0.125, detail);
    } else if (kind === 'bars' || detail === 1) bars(mb, a, b, y0 + 2 * r, y1 - 0.02, 0.115, detail);
    else {
      const n = Math.max(2, Math.round((b - a) / 0.4));
      bars(mb, a, b, y0 + 2 * r, y1 - 0.02, (b - a) / n, detail, false);
      for (let i = 0; i < n; i++) {
        const x = a + ((b - a) * (i + 0.5)) / n;
        curl(mb, x, 0.34, 0.15, Math.PI * 0.5, Math.PI * 2.7);
        curl(mb, x, 0.66, 0.15, -Math.PI * 0.5, Math.PI * 1.7);
        curl(mb, x, 1.2, 0.13, Math.PI * 0.5, Math.PI * 2.7);
      }
    }
    if (detail === 0) mb.box(STEEL, x1 - 0.17, 0.98, -0.032, x1 - 0.02, 1.02, 0.032, { color: 0x4a4a4c, faces: 'xYzZ' });
    return mb.build();
  };
}

const YELLOW = [0xc9b57c, 0xb8a672, 0xd4c48e, 0xa39468];

/** Upright piece of bamboo. */
function stake(mb, x, y0, y1, r, detail, rng, z = 0) {
  const lean = rng.range(-0.012, 0.012);
  rod(mb, 'wood', [x, y0, z], [x + lean, y1, z + (detail === 0 ? lean : 0)], r, detail, { color: YELLOW[rng.int(0, 3)], ao: 0.95 });
}

/** Two metres of split bamboo on two rails. */
function bamboo(variant) {
  return (detail) => {
    const mb = new MeshBuilder();
    const rng = new Rng('bamboo', variant);
    const h = [1.32, 1.18, 1.42][variant];
    if (variant === 2 && detail === 0) {
      // Woven lattice of split canes.
      const n = 12;
      for (let i = 0; i <= n; i++) {
        const x = -1 + (2 * i) / n;
        for (const k of [1, -1]) {
          const end = Math.max(-1, Math.min(1, x + 0.36 * k));
          if (Math.abs(end - x) > 0.02) flat(mb, 'wood', [x, 0.02, 0.008 * k], [end, h, 0.008 * k], 0.013, { color: YELLOW[(i + (k > 0 ? 1 : 0)) % 4] });
        }
      }
    } else {
      const n = [17, 8][detail];
      for (let i = 0; i <= n; i++) {
        if (detail === 0 && variant === 1 && rng.chance(0.09)) continue;
        stake(mb, -1 + (2 * i) / n + rng.range(-0.02, 0.02), 0, h + rng.range(-0.09, 0.07), [rng.range(0.016, 0.024), rng.range(0.03, 0.042)][detail], detail, rng);
      }
    }
    for (const y of [0.32, h - 0.22]) rod(mb, 'wood', [-1.01, y, 0.03], [1.01, y + rng.range(-0.02, 0.02), 0.03], 0.019, detail, { color: YELLOW[1] });
    for (const x of [-0.98, 0.02]) stake(mb, x, 0, h + 0.14, 0.034, detail, rng, 0.055);
    return mb.build();
  };
}

/** Two metres of plaited coconut leaves tied to bamboo posts. */
function plaited(variant) {
  return (detail) => {
    const mb = new MeshBuilder();
    const rng = new Rng('plaited', variant);
    const rows = [4, 1][detail];
    const h = 1.45;
    for (let k = 0; k < rows; k++) {
      const [y0, y1] = [(h * k) / rows + (k ? -0.05 : 0.01), (h * (k + 1)) / rows + rng.range(-0.02, 0.03)];
      const color = [0xa68f62, 0x94805a, 0xb39c6b, 0x85734f][(k + variant) % 4];
      const z = 0.012 + 0.006 * (rows - k);
      const sag = detail === 0 ? rng.range(-0.03, 0.03) : 0;
      mb.face('roof_thatch', [[-1, y0, z], [1, y0, z], [1, y1 + sag, z - 0.012], [-1, y1 - sag, z - 0.012]], { color, aos: [0.7, 0.7, 1, 1] });
      mb.face('roof_thatch', [[1, y0, z - 0.006], [-1, y0, z - 0.006], [-1, y1 - sag, z - 0.018], [1, y1 + sag, z - 0.018]], { color, aos: [0.7, 0.7, 1, 1] });
    }
    for (const x of [-0.97, 0.03]) stake(mb, x, 0, h + 0.12, 0.032, detail, rng, -0.045);
    if (detail === 0) for (const y of [0.42, 1.2]) rod(mb, 'wood', [-1, y, 0.05], [1, y + rng.range(-0.03, 0.03), 0.05], 0.014, detail, { color: YELLOW[1] });
    return mb.build();
  };
}

/** A white glass globe on a gate post. */
function globe(detail) {
  const mb = new MeshBuilder();
  const n = [8, 5][detail];
  if (detail === 0) mb.lathe(STEEL, [[0.05, 0], [0.028, 0.05], [0.045, 0.08]], n, { color: 0x3c3c3e });
  const rings = [4, 2][detail];
  mb.lathe('plastic', Array.from({ length: rings + 1 }, (_, i) => {
    const a = -Math.PI * 0.42 + (Math.PI * 0.92 * i) / rings;
    return [Math.max(0, Math.cos(a) * 0.115), 0.185 + Math.sin(a) * 0.115];
  }), n, { smooth: true, color: 0xf7f4ea });
  return mb.build();
}

/** Radius of the kerb around trees on squares, at scale 1. */
export const KERB = 1.05;

/** A round kerb of masonry with earth in it. */
function kerb(detail) {
  const mb = new MeshBuilder();
  const n = [16, 8][detail];
  mb.lathe('plaster_stained', [[KERB, -0.15], [KERB, 0.36]], n, { ao: 0.8 });
  mb.lathe('plaster', [[KERB, 0.36], [0.87, 0.36]], n, { color: 0xf2efe6 });
  if (detail === 0) mb.lathe('plaster_stained', [[0.87, 0.36], [0.87, 0.26]], n, { ao: 0.7 });
  mb.lathe('earth', [[0.87, detail === 0 ? 0.26 : 0.34], [0, detail === 0 ? 0.3 : 0.34]], n, { ao: 0.75 });
  return mb.build();
}

/** Half length, half depth and height of the bench. */
export const BENCH = Object.freeze([0.75, 0.24, 0.78]);

/** A bench of precast concrete: two cheeks, a seat, a back. One sits looking along +z. */
function bench(detail) {
  const mb = new MeshBuilder();
  const [w, d, h] = BENCH;
  const faces = detail === 0 ? 'xXyYzZ' : 'YzZ';
  for (const x of [-w + 0.2, w - 0.2]) mb.box('concrete', x - 0.045, -0.06, -d + 0.04, x + 0.045, 0.4, d - 0.05, { faces: detail === 0 ? 'xXzZ' : 'zZ', ao: 0.75 });
  mb.box('concrete', -w, 0.4, -d + 0.02, w, 0.46, d, { faces, color: 0xf0ece4 });
  mb.box('concrete', -w, 0.52, -d, w, h, -d + 0.055, { faces, color: 0xf0ece4 });
  if (detail === 0) for (const x of [-w + 0.2, w - 0.2]) mb.box('concrete', x - 0.04, 0.46, -d + 0.004, x + 0.04, 0.52, -d + 0.05, { faces: 'xXzZ', ao: 0.7 });
  return mb.build();
}

/** @type {Record<string, (detail: 0 | 1) => import('../shared/mesh_builder.js').MeshPart[]>} */
export const panels = Object.fromEntries([
  ...['bars', 'jali', 'scroll'].flatMap((kind) => PANELS.map((l) => [`panel_${kind}_${Math.round(l * 100)}`, panelOf(kind, l)])),
  ...['sheet', 'bars', 'scroll', 'wood', 'bamboo'].flatMap((kind) => LEAVES.map((w) => [`gate_${kind}_${Math.round(w * 100)}`, leafOf(kind, w)])),
  ...Array.from({ length: BAMBOO.variants }, (_, i) => [`bamboo_${i}`, bamboo(i)]),
  ...Array.from({ length: LEAF.variants }, (_, i) => [`leaf_${i}`, plaited(i)]),
  ['globe', globe],
  ['kerb', kerb],
  ['bench', bench],
]);
