// Carved stonework of the gatehouses, modelled after photographs of all four gates (docs/references/landmarks.md): pilasters in the
// form of small shrines, niches with plain standing figures, rounded courses, bands of ornament, painted half pillars. The figures
// are abstract stand-ins for worn reliefs; nobody in particular is meant, and the deities of the real gates are left out.
//
// Everything stands against a wall: local z = 0 is its face, +z its outside, x to the right for someone who looks at it.

import { translation } from '../shared/mesh_builder.js';
import { withWinding } from '../shared/polygon.js';
import { FRIEZE, moulded, pier, skin } from './geom.js';
import { amalaka, plate, tintFor, turned } from './ornament.js';

/** Transform that moves the local origin to (x, y, z). */
export const at = translation;

/** @typedef {{material: string, color: number, smooth: number}} Stone color: tint for squared blocks; smooth: for carved pieces in plaster_stained, which has no joints */
export const CARVED = 'plaster_stained';

/**
 * Pilaster in the form of a small shrine: moulded foot, body with a raised middle, three eaves, ribbed cushion, pot.
 * @param {{x: number, y0: number, y1: number, half: number, out: number, stone: Stone, wear?: any, under?: boolean}} o under: close it below, for one that stands high up
 */
export function shrinePilaster(mb, { x, y0, y1, half, out, stone, wear, under = false }) {
  const h = y1 - y0;
  const look = { closed: false, color: stone.color, wear };
  const profile = [
    [0.08, 0, 0.5, 0.3], [0.08, 0.07 * h, 0.95, 0.2], [0.03, 0.09 * h, 0.6], [0.03, 0.12 * h, 0.55], [0.07, 0.135 * h, 0.7], [0.07, 0.175 * h, 1, 0.2], [0, 0.2 * h, 0.7, 0.2, 2, 3],
    [0, 0.55 * h, 0.75, 0.6], [0.14, 0.57 * h, 0.4], [0.16, 0.605 * h, 1, 0.3], [0.03, 0.645 * h, 0.75], [0.03, 0.665 * h, 0.45],
    [0.11, 0.68 * h, 0.5], [0.11, 0.7 * h, 1, 0.3], [-0.01, 0.735 * h, 0.75], [-0.01, 0.75 * h, 0.45], [0.06, 0.765 * h, 0.5], [0.06, 0.785 * h, 1, 0.3], [-0.05, 0.82 * h, 0.75],
  ];
  const levels = moulded(pier(half, out, x), profile, { closed: false, y: y0 });
  skin(mb, stone.material, levels, look);
  if (under) mb.cap(stone.material, [withWinding(levels[0].ring)], y0, { color: stone.color, ao: 0.4, up: false });
  mb.cap(stone.material, [withWinding(levels.at(-1).ring)], levels.at(-1).y, { color: stone.color, ao: 0.7 });
  // The middle of the body stands a little forward.
  skin(mb, stone.material, moulded(pier(half * 0.5, out + 0.045, x), [[0, 0.2 * h, 0.8, 0.2, 5, 3], [0, 0.55 * h, 0.7, 0.6]], { closed: false, y: y0 }), look);
  mb.within(at(x, y0, 0.02), () => {
    amalaka(mb, CARVED, 0.81 * h, 0.905 * h, half * 0.74, 0, { ribs: 14, color: stone.smooth, half: true });
    const r = half * 0.24;
    turned(mb, CARVED, [[r * 0.7, 0.9 * h, 0.6], [r, 0.935 * h], [r * 0.5, 0.965 * h, 0.8], [0, h]], { segments: 8, color: stone.smooth, half: true });
  });
}

/**
 * Shallow niche: a raised frame around a shaded ground, with a plain standing figure on a round pedestal when asked for.
 * @param {{x: number, y0: number, y1: number, half: number, depth?: number, stone: Stone, figure?: boolean}} o
 */
export function niche(mb, { x, y0, y1, half, depth = 0.12, stone, figure = true, under = false }) {
  const w = 0.1;
  const look = { color: stone.smooth };
  mb.box(CARVED, x + half, y0, 0, x + half + w, y1, depth, { faces: 'xXz', ...look });
  mb.box(CARVED, x - half - w, y0, 0, x - half, y1, depth, { faces: 'xXz', ...look });
  mb.box(CARVED, x - half - w * 1.5, y1, 0, x + half + w * 1.5, y1 + 0.1, depth + 0.05, { faces: 'xXyYz', ...look });
  mb.box(CARVED, x - half - w * 1.3, y0 - 0.09, 0, x + half + w * 1.3, y0, depth + 0.04, { faces: under ? 'xXyYz' : 'xXyz', ...look });
  mb.quad(CARVED, [x - half, y0, 0.006], [x + half, y0, 0.006], [x + half, y1, 0.006], [x - half, y1, 0.006], { ...look, aos: [0.55, 0.55, 0.35, 0.35] });
  if (figure) standingFigure(mb, { x, y: y0, height: (y1 - y0) * 0.92, color: stone.smooth });
}

/** Plain standing figure in relief on a round pedestal: a worn carving, without face, attributes or colour. */
export function standingFigure(mb, { x, y, height: h, color, turn = 1 }) {
  const look = { color };
  const round = (rows, segments, half = false) => turned(mb, CARVED, rows.map(([r, t, ao = 1]) => [r * h, t * h, ao]), { segments, ...look, half });
  mb.push([1, 0, 0, x, 0, 1, 0, y, 0, 0, 0.62, 0]);
  round([[0.18, 0, 0.6], [0.18, 0.05, 0.8], [0.2, 0.11], [0.2, 0.145], [0, 0.146]], 10, true);
  const limb = (points, radii, n = 4) => mb.tube(CARVED, points.map(([a, b, c]) => [turn * a * h, b * h, c * h]), radii.map((r) => r * h), n, look);
  limb([[0.055, 0.14, 0.09], [0.06, 0.32, 0.12], [0.05, 0.52, 0.1]], [0.034, 0.045, 0.066]);
  limb([[-0.06, 0.14, 0.09], [-0.045, 0.33, 0.13], [-0.04, 0.52, 0.1]], [0.034, 0.045, 0.066]);
  mb.within([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0.8, 0.09 * h], () => {
    round([[0.105, 0.47], [0.07, 0.61], [0.105, 0.74], [0.035, 0.8, 0.7]], 6);
    round([[0.03, 0.795, 0.7], [0.06, 0.85], [0.072, 0.89], [0.04, 0.95], [0, 1]], 6);
  });
  limb([[0.11, 0.755, 0.09], [0.155, 0.62, 0.1], [0.06, 0.6, 0.2]], [0.032, 0.027, 0.02], 3);
  limb([[-0.11, 0.755, 0.09], [-0.16, 0.6, 0.09], [-0.15, 0.44, 0.13]], [0.032, 0.027, 0.02], 3);
  mb.pop();
}

/**
 * Nine arched panels side by side, as on the lintel of the north gate: the row of the nine planets. Plain bosses stand in for the
 * seated figures.
 * @param {{half: number, y0: number, y1: number, color: number, ground?: number, material?: string}} o
 */
export function nineArches(mb, { half, y0, y1, color, ground, material = CARVED }) {
  const cell = (2 * half) / 9;
  const h = y1 - y0;
  const [a, spring, rib] = [Math.min(cell * 0.4, h * 0.62), h * 0.52, Math.min(0.035, h * 0.09)];
  const arch = (w, top) => [[w, 0], [w, spring], [w * 0.72, spring + (top - spring) * 0.55], [0, top], [-w * 0.72, spring + (top - spring) * 0.55], [-w, spring], [-w, 0]];
  for (let k = 0; k < 9; k++) {
    mb.within(at((k - 4) * cell, y0 + h * 0.05, 0), () => {
      const [outer, inner] = [arch(a, h * 0.92), arch(a - rib * 1.6, h * 0.92 - rib * 2)];
      plate(mb, material, inner.map(([p, q]) => [p, q, 0.65]), 0.004, { color: ground ?? color, uv: [k * 0.37, 0] });
      for (let i = 0; i + 1 < outer.length; i++) {
        const [o0, o1, n0, n1] = [outer[i], outer[i + 1], inner[i], inner[i + 1]];
        mb.quad(material, [o0[0], o0[1], rib], [o1[0], o1[1], rib], [n1[0], n1[1], rib], [n0[0], n0[1], rib], { color });
        mb.quad(material, [n0[0], n0[1], rib], [n1[0], n1[1], rib], [n1[0], n1[1], 0], [n0[0], n0[1], 0], { color, ao: 0.7 });
        mb.quad(material, [o1[0], o1[1], rib], [o0[0], o0[1], rib], [o0[0], o0[1], 0], [o1[0], o1[1], 0], { color, ao: 0.85 });
      }
      // A seated shape without features: seat, body, head.
      const u = Math.min(a * 1.5, h * 0.8);
      const boss = (rows) => turned(mb, material, rows.map(([r, y, ao = 1]) => [r * u, y * u, ao]), { segments: 8, half: true, color });
      mb.push([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0.55, 0]);
      boss([[0.36, 0, 0.6], [0.38, 0.08], [0.3, 0.16, 0.7], [0.33, 0.28], [0.17, 0.38, 0.8], [0.19, 0.55], [0.07, 0.62, 0.7]]);
      boss([[0.06, 0.61, 0.7], [0.12, 0.7], [0.09, 0.82], [0, 0.88]]);
      mb.pop();
    });
  }
}

/** Levels of rounded courses between y0 and y1, `out` proud of the wall, for skin(). */
export function rolls(y0, y1, count, out) {
  const u = (y1 - y0) / count;
  return Array.from({ length: count }, (_, i) => y0 + i * u).flatMap((y, i) => [
    [out * 0.25, y, 0.35, 0.5, (i * 3) % 8, 0.5, -0.85], [out, y + 0.5 * u, 1, 0.35, ((i * 3) % 8) + 0.5, 0.5, 0], [out * 0.25, y + 0.97 * u, 0.7, 0.1, undefined, undefined, 0.85],
  ]);
}

/** Levels of flat courses between y0 and y1, `out` proud of the wall, with a dark hollow joint under each, for skin(). */
export function courses(y0, y1, count, out) {
  const u = (y1 - y0) / count;
  return Array.from({ length: count }, (_, i) => y0 + i * u).flatMap((y) => [[0, y, 0.25, 0.7], [0, y + 0.13 * u, 0.25, 0.7], [out, y + 0.2 * u, 0.7, 0.4], [out, y + 0.97 * u, 1, 0.15]]);
}

/**
 * Flat strip of ornament in the plane z from the material stone_carved. It runs from a to b and lies on the left of that direction.
 * @param {{a: [number, number], b: [number, number], width: number, z: number, band: keyof typeof FRIEZE, color?: number, ao?: number}} o
 */
export function carvedStrip(mb, { a, b, width, z, band, color, ao = 1 }) {
  const [v0, v1] = FRIEZE[band];
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const [nx, ny] = [(-(b[1] - a[1]) / len) * width, ((b[0] - a[0]) / len) * width];
  const u = (len * (v1 - v0)) / width;
  mb.quad('stone_carved', [a[0], a[1], z], [b[0], b[1], z], [b[0] + nx, b[1] + ny, z], [a[0] + nx, a[1] + ny, z], { uv: [[0, v0], [u, v0], [u, v1], [0, v1]], color, ao });
}

/** Painted patterns of the door frames: [length of a repeat in widths of the band, polygons as [along, across] in halves of the width]. */
const diamond = (a, b = a) => [[a, 0], [0, b], [-a, 0], [0, -b]];
const PATTERNS = Object.freeze({
  dots: [1.25, [diamond(0.42)]],
  checks: [0.9, [[[-0.45, -1], [0.1, -1], [0.45, 1], [-0.1, 1]]]],
  dashes: [0.95, [[[-0.5, -0.86], [-0.14, -0.86], [0.5, 0.86], [0.14, 0.86]]]],
  flowers: [1, [diamond(0.56, 0.2), diamond(0.2, 0.56)]],
  lozenges: [0.95, [diamond(0.62, 0.66)]],
});

/**
 * Flat painted marks along a line in the plane z, facing +z.
 * @param {Array<[number, number]>} run corners of the line as [x, y]
 * @param {{form: keyof typeof PATTERNS, width: number, color: number, material?: string}} o width of the band they fill
 */
export function marks(mb, run, z, { form, width, color, material = 'plaster' }) {
  const [repeat, shapes] = PATTERNS[form];
  for (let i = 0; i + 1 < run.length; i++) {
    const [[ax, ay], [bx, by]] = [run[i], run[i + 1]];
    const len = Math.hypot(bx - ax, by - ay);
    const [dx, dy] = [(bx - ax) / len, (by - ay) / len];
    const count = Math.floor(len / (repeat * width));
    for (let k = 0; k < count; k++) {
      const t = ((k + 0.5) / count) * len;
      for (const shape of shapes) {
        mb.face(material, shape.map(([along, across]) => {
          const [p, q] = [t + (along * width) / 2, (across * width) / 2];
          return [ax + dx * p - dy * q, ay + dy * p + dx * q, z];
        }), { color });
      }
    }
  }
}

/** Plain upright boss in half relief on y = 0: a slender lozenge in two paints. It stands for a figure that is not shown. */
export function uprightBoss(mb, { height: h, half: r, upper, lower, material = CARVED }) {
  mb.push([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0.6, 0]);
  const part = (color, rows) => turned(mb, material, rows.map(([s, t, ao = 1]) => [s * r, t * h, ao]), { segments: 10, half: true, color });
  part(lower, [[0.7, 0, 0.6], [0.78, 0.1], [1, 0.42]]);
  part(upper, [[1, 0.42], [0.8, 0.68], [0.42, 0.9], [0, 1]]);
  mb.pop();
}

function stud(mb, size, material, color) {
  const [s, tip] = [size / 2, [0, 0, size * 0.22]];
  const ring = [[s, 0, 0], [0, s, 0], [-s, 0, 0], [0, -s, 0]];
  ring.forEach((p, i) => mb.tri(material, p, ring[(i + 1) % 4], tip, { color }));
}

/** The same in rows around the front half of an upright shaft of radius r, by turns. */
function studsAround(mb, { r, y0, y1, rows, per, size, color }) {
  for (let i = 0; i < rows; i++) {
    for (let k = 0; k < per; k++) {
      const a = ((k + (i % 2 ? 0.75 : 0.25)) / per) * Math.PI - Math.PI / 2;
      const [s, c] = [Math.sin(a), Math.cos(a)];
      mb.within([c, 0, s, s * r, 0, 1, 0, y0 + ((i + 0.5) / rows) * (y1 - y0), -s, 0, c, c * r], () => stud(mb, size, 'plaster', color));
    }
  }
}

/** Paint of painted gates, faded and dusty. Judged from photographs of 2013 to 2024. */
export const GATE_PAINT = Object.freeze({
  green: 0x3f7a62, pink: 0xc48f8c, red: 0x9c4a40, yellow: 0xbd9a4a, blue: 0x5f86ae, blueDeep: 0x3d628c, pale: 0xcdd2cf,
});
/** Paint of the half pillars of the Lion Gate, repainted by 2026: measured on two photographs against the limewash next to them. */
const HALF_PILLAR = Object.freeze({ green: 0x45906c, orange: 0xb75a40, yellow: 0xc69a38, blue: 0x5a7db8, blueDeep: 0x46669f, ring: 0x86a996, magenta: 0xb44a7c, pale: 0xe4d3da });

// Original non-figurative paired rhombus outline on the existing faceted shaft.
 // References show finely repeated pale pattern on the painted Lion Gate half columns, not protruding studs.
 // Every tile stays within one existing planar angular facet. No radial expansion beyond 5mm, no physical step or collider.
function halfLattice(mb, { segments, y0, y1, radius, rows, r, color }) {
  const facets = segments / 2;
  const da = Math.PI / facets;
  const dy = (y1 - y0) / rows;
  for (let col = 0; col < facets; col++) {
    const centre = -Math.PI / 2 + (col + .5) * da;
    const project = (u, v) => {
      const a = centre + u * da;
      const y = v;
      const surface = radius(y) * Math.cos(da / 2) / Math.cos(a - centre);
      const q = surface + .0035; // 3.5 mm proud paint/carved edge, following original facet
      return [Math.sin(a) * q, y, Math.cos(a) * q];
    };
    for (let n = 0; n < rows; n++) {
      const cy = y0 + (n + .5) * dy;
      const corners = f => [[-.43 * f, cy], [0, cy - .45 * dy * f], [.43 * f, cy], [0, cy + .45 * dy * f]];
      const outer = corners(1).map(p => project(...p)), inner = corners(.72).map(p => project(...p));
      for (let k = 0; k < 4; k++) {
        const j = (k + 1) % 4;
        mb.quad('plaster', outer[k], outer[j], inner[j], inner[k], { color, ao: .92 + .02 * ((n + col + k) % 4) });
      }
    }
  }
}

/** Painted half pillar beside the door, standing on y = 0: patterned shaft, stack of discs, square capital, lotus top. */
export function halfPillar(mb, lod, { height = 4.2, r = 0.4, latticeTrial = false } = {}) {
  const c = HALF_PILLAR;
  const k = height / 4.2;
  const segments = lod === 0 ? 20 : 8;
  const row = ([s, y, ao = 1, soil = 0, sharp = false]) => [s * r, y * k, ao, soil, sharp];
  const part = (color, rows) => turned(mb, 'plaster', rows.map(row), { segments, half: true, color });
  const carved = (color, band, rows) => turned(mb, 'stone_carved', rows.map(row), { segments, half: true, color: tintFor('stone_carved', color), band });
  if (lod) {
    part(c.green, [[1.1, 0, 0.7], [1.05, 0.66]]);
    part(c.magenta, [[0.9, 0.66], [0.9, 2.3]]);
    if (latticeTrial) {
      halfLattice(mb, {segments, y0:.7*k, y1:1.28*k, radius:()=>.9*r, rows:3, r, color:c.pale});
      halfLattice(mb, {segments, y0:1.62*k, y1:2.22*k, radius:()=>.9*r, rows:3, r, color:c.pale});
    }
    part(c.yellow, [[1.05, 2.3], [1.15, 2.4], [1.15, 2.86]]);
    part(c.orange, [[1.15, 2.86], [1.15, 3.2]]);
    part(c.green, [[1.15, 3.2], [1.15, 3.55]]);
    mb.box('plaster', -1.25 * r, 3.55 * k, 0, 1.25 * r, 3.98 * k, 1.25 * r, { faces: 'xXYz', color: c.blueDeep });
    part(c.pale, [[1.1, 3.98], [1.15, 4.06], [0, 4.2]]);
    return;
  }
  part(c.green, [[1.12, 0, 0.55, 0, true], [1.12, 0.12, 1, 0, true], [1.02, 0.15, 0.8]]);
  carved(c.green, 'vine', [[1.02, 0.15, 0.8], [1.02, 0.56, 1]]);
  part(c.green, [[1.02, 0.56, 1], [1.12, 0.6, 1], [1.12, 0.66, 1, 0, true], [0.9, 0.67, 0.7]]);
  // No tint makes the carved stone pink: the shaft is smooth, with a lattice of pale lozenges.
  part(c.magenta, [[0.9, 0.67, 0.75], [0.9, 1.3, 1]]);
  if (latticeTrial) halfLattice(mb, {segments,y0:.7*k,y1:1.28*k,radius:()=>.9*r,rows:6,r,color:c.pale});
  else studsAround(mb, { r: 0.9 * r, y0: 0.7 * k, y1: 1.28 * k, rows: 4, per: 7, size: 0.13, color: c.pale });
  carved(c.green, 'petals', [[0.9, 1.3, 0.7], [1.08, 1.38], [1.08, 1.5], [0.9, 1.58, 0.8]]);
  part(c.magenta, [[0.9, 1.58, 0.8], [0.88, 2.24, 0.9]]);
  if (latticeTrial) halfLattice(mb, {segments,y0:1.62*k,y1:2.22*k,radius:y=>r*(.9-.02*((y/k-1.58)/.66)),rows:6,r,color:c.pale});
  else studsAround(mb, { r: 0.89 * r, y0: 1.62 * k, y1: 2.22 * k, rows: 4, per: 7, size: 0.13, color: c.pale });
  carved(c.ring, 'arches', [[0.88, 2.24, 0.8, 0, true], [0.96, 2.26, 1], [1, 2.48, 0.9]]);
  const discs = [c.yellow, c.yellow, c.orange, c.orange, c.orange, c.green, c.green];
  const u = (3.55 - 2.48) / discs.length;
  discs.forEach((color, i) => {
    const y = 2.48 + i * u;
    if (latticeTrial) {
      // The same profile and projection, but the central ring face carries a native stone-carved bead band.
      part(color, [[0.96,y,.4],[1.17,y+.22*u,.85]]);
      carved(color,'beads',[[1.17,y+.22*u,.85],[1.17,y+.78*u,1]]);
      part(color, [[1.17,y+.78*u,1],[.96,y+u,.45]]);
    } else part(color, [[0.96, y, 0.4], [1.17, y + 0.22 * u, 0.85], [1.17, y + 0.78 * u, 1], [0.96, y + u, 0.45]]);
  });
  mb.box('plaster', -0.05, 2.48 * k, r, 0.05, 3.55 * k, r * 1.25, { faces: 'xXz', color: c.blue });
  // Square capital with upright flutes.
  const s = 1.25 * r;
  mb.box('plaster', -s, 3.55 * k, 0, s, 3.98 * k, s, { faces: 'xXyYz', color: c.blueDeep });
  const step = (2 * s) / 7;
  for (let i = -3; i <= 3; i++) if (i) mb.box('plaster', (i - 0.28) * step, 3.6 * k, s, (i + 0.28) * step, 3.93 * k, s + 0.025, { faces: 'xXyz', color: c.blue });
  mb.box('plaster', -0.45 * step, 3.58 * k, s, 0.45 * step, 3.95 * k, s + 0.04, { faces: 'xXyz', color: c.pale });
  // Lotus: petals that hang over the capital, with a flat top.
  turned(mb, 'plaster', [[1.05, 3.97, 0.7], [1.24, 4.0, 0.9], [1.12, 4.09], [0.6, 4.18, 1, 0, true], [0, 4.2]].map(row), { ribs: 14, perRib: 2, depth: 0.12, creviced: 0.3, stain: 0.3, half: true, color: c.magenta });
}

/** Upright strap over the middle of rounded courses, notched where the courses meet. */
export function strap(mb, stone, { x, y0, y1, half = 0.11, out, notches = 1 }) {
  const u = (y1 - y0) / notches;
  for (let i = 0; i < notches; i++) mb.box(CARVED, x - half, y0 + i * u, 0, x + half, y0 + (i + 0.86) * u, out, { faces: 'xXyYz', color: stone.smooth, ao: 0.95 });
}
