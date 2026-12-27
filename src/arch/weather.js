// Age and use on a wall: dark runs of water below ledges, sills and joints, plaster that has come off, cement let in behind
// cables, walled-up windows, bills, painted advertisements, cables. Thin polygons a few millimetres in front of the wall mesh.
// Runs wear the wall's own material and end in exactly its colour, so that their tips have no edge. The middle of a wall stays
// clean; the dark foot, where rain splashes, is drawn by src/render/weather.js.

import { D, F, L, R, T, mix, shade } from './pen.js';
import { BRICK } from './skin.js';
import { TRADES } from './trades.js';

const WHITE = 0xffffff;
const SOOT = 0x37342e;
const DAMP = 0x6a6653;

/** @typedef {import('./wall.js').Band} Band */

/** Tint, visibility, material and texture of a wall at height y, as its bands draw it. */
export function toneAt(bands, y) {
  let b = bands[0];
  for (const q of bands) if (y > q.y0 - 1e-6) b = q;
  const t = Math.max(0, Math.min(1, (y - b.y0) / (b.y1 - b.y0 || 1)));
  const lo = b.aoLo ?? 1;
  return { c: b.lo === b.hi ? b.lo : mix(b.lo, b.hi, t), ao: lo + ((b.aoHi ?? lo) - lo) * t, m: b.m, band: b };
}

/**
 * Stain with one straight and one ragged edge.
 * @param {1 | -1} dir -1 hangs down from y, 1 rises from y
 * @param {(x0: number, x1: number) => number} room how long it may be there
 * @param {[boolean, boolean]} ends does it go on round the corner? Otherwise it fades out.
 */
export function fringe(pen, bands, x0, x1, y, dir, long, strength, rng, step, room, ends = [true, true], z = 0.004) {
  const n = Math.max(2, Math.round((x1 - x0) / step));
  const at0 = toneAt(bands, y + dir * 0.02);
  const dark = dir < 0 ? SOOT : DAMP;
  const l = pen.layer(at0.m);
  pen.lay(at0.band);
  l.room(n * 2 + 2, n * 6);
  let last = -1;
  let wave = rng.range(0.3, 0.9);
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * (i + (i > 0 && i < n ? rng.range(-0.3, 0.3) : 0))) / n;
    // Water keeps to its ways: long and short stretches rather than a row of teeth.
    wave = Math.max(0.12, Math.min(1.15, wave + rng.range(-0.55, 0.55)));
    const reach = Math.max(0.03, Math.min(long * wave, room(x - (x1 - x0) / n, x + (x1 - x0) / n)));
    const k = (i === 0 && !ends[0]) || (i === n && !ends[1]) ? 0 : strength * (0.45 + 0.6 * wave) * rng.range(0.7, 1.1);
    const b = toneAt(bands, y + dir * reach);
    const at = pen.vertex(l, x, y, z, 0, 0, 1, x, y, mix(at0.c, dark, Math.min(0.92, k)), at0.ao);
    pen.vertex(l, x, y + dir * reach, z, 0, 0, 1, x, y + dir * reach, b.c, b.ao);
    if (last >= 0) {
      if (dir < 0) {
        pen.triangle(l, last + 1, at + 1, at);
        pen.triangle(l, last + 1, at, last);
      } else {
        pen.triangle(l, last, at, at + 1);
        pen.triangle(l, last, at + 1, last + 1);
      }
    }
    last = at;
  }
  pen.lay(null);
}

/**
 * Dirty water below a sill, a joint or the end of a parapet: a narrow dark run that is gone at its tip.
 * @param {number} strength 0.2 to 0.45 make it 15 to 35 % darker than the wall
 */
export function streak(pen, bands, x, y, w, long, strength, z = 0.0045, dirt = SOOT) {
  const a = toneAt(bands, y - 1e-3);
  const b = toneAt(bands, y - long);
  const l = pen.layer(a.m);
  pen.lay(a.band);
  l.room(4, 6);
  const dark = mix(a.c, dirt, strength);
  const tip = w * 0.24;
  const k = pen.vertex(l, x - w / 2, y, z, 0, 0, 1, x - w / 2, y, dark, a.ao);
  pen.vertex(l, x - tip, y - long, z, 0, 0, 1, x - tip, y - long, b.c, b.ao);
  pen.vertex(l, x + tip, y - long, z, 0, 0, 1, x + tip, y - long, b.c, b.ao);
  pen.vertex(l, x + w / 2, y, z, 0, 0, 1, x + w / 2, y, dark, a.ao);
  pen.triangle(l, k, k + 1, k + 2);
  pen.triangle(l, k, k + 2, k + 3);
  pen.lay(null);
}

/**
 * Some of them below an edge from x0 to x1: one is long and dark, the others give up sooner, and no two are as far apart as the next.
 * @param {(x0: number, x1: number) => number} room how long one may be there
 */
export function drips(pen, bands, x0, x1, y, long, strength, rng, n, room = () => 9, z = 0.0045, squeeze = 1) {
  const first = rng.int(0, n - 1);
  const gaps = Array.from({ length: n }, () => rng.range(0.2, 1) ** 1.5);
  const all = gaps.reduce((a, b) => a + b, 0) / (x1 - x0);
  let a = x0;
  for (let i = 0; i < n; i++) {
    const b = a + gaps[i] / all;
    const far = i === first ? rng.range(0.62, 1) : rng.range(0.16, 0.55);
    const w = Math.min(rng.range(0.03, 0.05 + 0.03 * far), Math.max(0.026, (b - a) * 0.96));
    const x = a + w / 2 + Math.max(0, b - a - w) * rng.float();
    const reach = Math.min(long * far, room(x - w / 2, x + w / 2));
    if (reach > 0.12) streak(pen, bands, x, y, w, reach * squeeze, strength * (0.5 + 0.5 * far) * rng.range(0.8, 1), z);
    a = b;
  }
}

/** Flat polygon, star-shaped about its middle. `outline`: x, y, ... counter-clockwise. */
function plate(pen, m, outline, z, c, ao = 0.95) {
  const n = outline.length / 2;
  let [cx, cy] = [0, 0];
  for (let i = 0; i < n; i++) {
    cx += outline[i * 2] / n;
    cy += outline[i * 2 + 1] / n;
  }
  const l = pen.layer(m);
  l.room(n + 1, n * 3);
  const k = pen.vertex(l, cx, cy, z, 0, 0, 1, cx, cy, c, ao);
  for (let i = 0; i < n; i++) {
    const [x, y] = [outline[i * 2], outline[i * 2 + 1]];
    pen.vertex(l, x, y, z, 0, 0, 1, x, y, c, ao);
    pen.triangle(l, k, k + 1 + i, k + 1 + ((i + 1) % n));
  }
}

/**
 * Plaster that has come off, or cement that was put on, from a straight edge up to a torn one. The torn edge wanders like a
 * coastline, in wide bays with small teeth; brick below it lies a little deeper, so the plaster above throws a line of shade.
 */
function ragged(pen, { x0, x1, y0, y1, side, m }, rng, detail, coat) {
  const upright = side === 'left' || side === 'right' || side === 'pipe';
  const [a, b] = upright ? [y0, y1] : [x0, x1];
  const deep = side === 'pipe' ? (x1 - x0) / 2 : upright ? x1 - x0 : y1 - y0;
  const n = Math.max(4, Math.min([18, 14][detail] ?? 10, Math.round((b - a) / ([0.2, 0.27][detail] ?? 0.38))));
  const wander = () => {
    const out = [];
    const count = Math.max(2, Math.min(5, Math.round((b - a) / 0.9)));
    const bays = Array.from({ length: count + 1 }, () => rng.range(0.24, 0.96));
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const k = Math.min(count - 1, Math.floor(t * count));
      const r = Math.max(0.14, Math.min(1, bays[k] + (bays[k + 1] - bays[k]) * (0.5 - 0.5 * Math.cos((t * count - k) * Math.PI)) + rng.range(-0.1, 0.1)));
      out.push(deep * r * (side === 'pipe' ? 0.45 + 0.55 * r : Math.min(1, 0.12 + 6 * Math.min(t, 1 - t))));
    }
    return out;
  };
  const along = Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * (i + (i > 0 && i < n ? rng.range(-0.32, 0.32) : 0))) / n);
  const reach = wander();
  const other = side === 'pipe' ? wander() : null;
  const mid = (x0 + x1) / 2;
  /** A point r away from the straight edge, at s along it. */
  const at = (s, r) => (side === 'foot' ? [s, y0 + r] : side === 'top' ? [s, y1 - r] : side === 'left' ? [x0 + r, s] : side === 'right' ? [x1 - r, s] : [mid + r, s]);
  const flip = side === 'top' || side === 'right';
  const strip = (mat, z, c, grow, aoEdge, aoTorn) => {
    const l = pen.layer(mat);
    l.room((n + 1) * 2, n * 6);
    let last = -1;
    for (let i = 0; i <= n; i++) {
      const s = i === 0 ? along[0] : i === n ? along[n] : along[i];
      const [px, py] = at(s, side === 'pipe' ? -(other[i] + grow) : 0);
      const [qx, qy] = at(s, Math.max(0.01, reach[i] + grow));
      const k = pen.vertex(l, px, py, z, 0, 0, 1, px, py, c, aoEdge);
      pen.vertex(l, qx, qy, z, 0, 0, 1, qx, qy, c, aoTorn);
      if (last >= 0) {
        // Left and pipe run upwards with the torn edge to the right; foot runs to the right with it above.
        const ccw = side === 'foot' ? [last, k, k + 1, last + 1] : [last, last + 1, k + 1, k];
        const q = flip ? (side === 'top' ? [last + 1, k + 1, k, last] : [last + 1, last, k, k + 1]) : ccw;
        pen.triangle(l, q[0], q[1], q[2]);
        pen.triangle(l, q[0], q[2], q[3]);
      }
      last = k;
    }
  };
  if (m === 'old') {
    // The coat before the last one, and cement where that has gone too.
    strip('plaster', 0.006, coat, 0.02, 0.9, 0.95);
    if (deep > 0.3) strip('concrete', 0.008, 0xf4efe3, -deep * 0.3, 0.88, 0.9);
  } else if (m === 'brick') {
    if (detail < 3) strip('concrete', 0.006, 0xf6f0e2, 0.045, 0.92, 0.95);
    strip('brick', 0.009, BRICK, 0, 0.9, side === 'foot' || side === 'pipe' ? 0.62 : 0.8);
  } else {
    const [mat, tint] = mended(m);
    strip(mat, 0.006, tint, 0, 0.94, 0.97);
  }
}

/** New plaster around a window, as far as the trowel went. */
function ring(pen, { x0, x1, y0, y1, hole: [a, b, c, d], m }, rng) {
  const [mat, tint] = mended(m);
  const z = 0.004;
  const off = (v, most) => v * rng.range(0.6, 1) * most;
  const [l, r, u, o] = [a - x0, x1 - b, c - y0, y1 - d];
  const corners = [[a - off(l, 1), c - off(u, 1)], [b + off(r, 1), c - off(u, 1)], [b + off(r, 1), d + off(o, 1)], [a - off(l, 1), d + off(o, 1)]];
  const inner = [[a, c], [b, c], [b, d], [a, d]];
  const out = [[0, -u], [r, 0], [0, o], [-l, 0]];
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    const t = rng.range(0.35, 0.65);
    const k = rng.range(0.7, 1);
    const [px, py] = [inner[i][0] + (inner[j][0] - inner[i][0]) * t + out[i][0] * k, inner[i][1] + (inner[j][1] - inner[i][1]) * t + out[i][1] * k];
    pen.face(mat, [...inner[i], z, ...corners[i], z, px, py, z, ...corners[j], z, ...inner[j], z], tint, 0.96);
  }
}

/** New paint of the front that turned the corner: strokes of the roller side by side, each as long as the arm happened to reach. */
function overlap(pen, { x0, x1, y0, y1, side }, rng, detail, c) {
  const n = Math.max(2, Math.round((y1 - y0) / (detail < 2 ? 0.3 : 0.55)));
  const w = x1 - x0;
  const z = 0.0065;
  const l = pen.layer('plaster');
  l.room((n + 1) * 2, n * 6);
  let drift = rng.range(0.7, 0.9);
  for (let i = 0; i <= n; i++) {
    drift = Math.max(0.55, Math.min(0.95, drift + rng.range(-0.08, 0.08)));
    const y = y0 + ((y1 - y0) * (i + (i > 0 && i < n ? rng.range(-0.25, 0.25) : 0))) / n;
    const reach = w * Math.min(1, drift + (i % 2 ? 0.05 : -0.05) * rng.range(0.2, 1.6));
    const [a, b] = side === 'left' ? [0, reach] : [x1 - reach, x1];
    const k = pen.vertex(l, a, y, z, 0, 0, 1, a, y, c, 0.95);
    pen.vertex(l, b, y, z, 0, 0, 1, b, y, c, 0.95);
    if (i > 0) {
      pen.triangle(l, k - 2, k - 1, k + 1);
      pen.triangle(l, k - 2, k + 1, k);
    }
  }
}

/**
 * One mark of dress.js.
 * @param {number} detail 0 or 1 close by, 2 on side walls, 4 from afar
 * @returns {{face: any, board: number} | null} what is written there, for an advertisement of a trade
 */
export function drawMark(pen, bands, mark, p, rng, detail, signs, z = 0.005) {
  const { x0, x1, y0, y1 } = mark;
  const middle = toneAt(bands, (y0 + y1) / 2);
  const { age } = mark;
  switch (mark.kind) {
    case 'ragged':
      ragged(pen, mark, rng, detail, p.palette.wall);
      break;
    case 'ring':
      ring(pen, mark, rng);
      break;
    case 'coat':
      overlap(pen, mark, rng, detail, p.palette.front);
      break;
    case 'blocked': {
      // The lintel stays; what fills the hole was never made to match.
      const brick = mark.m === 'brick';
      pen.front(brick ? 'brick' : 'concrete', x0, x1, y0, y1, z, brick ? BRICK : 0xf4efe3, 0.86, 0.72);
      if (detail < 3) pen.box('concrete', x0 - 0.14, x1 + 0.14, y1, y1 + 0.12, 0, 0.012, 0xf6f0e2, F, 0.95);
      if (detail < 2) pen.front('concrete', x0 - 0.05, x1 + 0.05, y0 - 0.07, y0, z + 0.001, 0xe4dccb, 0.9);
      break;
    }
    case 'chase':
      if (middle.m === 'metal_sheet' || middle.m === 'wood') pen.front(middle.m, x0, x1, y0, y1, z, shade(middle.c, 0.72), 0.8);
      else pen.front('concrete', x0, x1, y0, y1, z, 0xf4efe3, 0.94);
      break;
    case 'runs':
      if (mark.below) for (const [a, b] of [[x0, x0 + 0.13], [x1 - 0.13, x1]]) drips(pen, bands, a, b, y1, y1 - y0, 0.22 + age * 0.24, rng, detail < 2 ? 2 : 1);
      else drips(pen, bands, x0, x1, y1, y1 - y0, 0.24 + age * 0.24, rng, Math.max(3, Math.min(detail < 3 ? 9 : 4, Math.round((x1 - x0) / 0.42))), undefined, z);
      break;
    case 'column':
    case 'beam':
      pen.front('concrete', x0, x1, y0, y1, z + (mark.kind === 'beam' ? 0.002 : 0.001), 0xf6f1e6, 0.95);
      break;
    case 'advert':
      return advert(pen, mark, middle, p, rng, detail, signs, z);
    case 'bills':
      bills(pen, mark, rng, detail, z);
      break;
    default:
  }
  return null;
}

/** Material and tint of what a wall was mended with: `new`: pale plaster that nobody has painted yet; `grey`: cement still dark; `cement`. */
export const mended = (m) => (m === 'new' ? ['plaster', 0xe4dac4] : ['concrete', m === 'grey' ? 0xc2bcb0 : 0xf4efe3]);

/** Ground of the public place signs, as src/signage paints them. */
const PLACE_BOARD = 0x1d5c3a;
/** Fields of colour of an advertisement that nobody can read any more. */
const FADED = [[0x2f5f9a, 0xf2e2a8, 0xb8402f], [0xe2b23a, 0x9a3428, 0x2f4f7a], [0xc7503c, 0xf4ead2, 0x35704a], [0x3f8a5a, 0xf6ecd0, 0xc9562f], [0xf0ead8, 0x2f64a0, 0xb8402f]];

/** Painted advertisement, years old: its ground has gone thin and flakes. */
function advert(pen, { x0, x1, y0, y1, trade, say, word, arrow, seed }, on, p, rng, detail, signs, z) {
  const width = x1 - x0;
  const height = y1 - y0;
  const wall = on.m === 'concrete' ? 0xbdbab0 : on.m === 'brick' ? 0xa9745f : on.c;
  const thin = rng.range(0.14, 0.4);
  let ground;
  let said = null;
  if (word) {
    // Lettering in Odia comes from the published strings of the sign atlas or not at all; without it, two pale bars.
    const [w, h, cx, middle] = [width * 0.86, height * (arrow ? 0.52 : 0.68), (x0 + x1) / 2, y0 + height * (arrow ? 0.64 : 0.5)];
    const ink = mix(0xf5f5ee, wall, 0.3);
    // The same tone as behind the lettering, which cannot be made lighter.
    ground = mix(shade(PLACE_BOARD, 0.94), wall, 0.03 + thin * 0.12);
    pen.front('plaster', x0, x1, y0, y1, z + 0.001, ground, 0.95);
    const face = signs?.({ string: word, width: w, height: h }) ?? null;
    if (face) lettering(pen, face, cx, middle, w, h, z + 0.003, 0xe6e0d2);
    else for (const [at, tall, long] of [[0.2, 0.3, 0.4], [-0.24, 0.2, 0.34]]) pen.front('plaster', cx - w * long, cx + w * long, middle + h * (at - tall / 2), middle + h * (at + tall / 2), z + 0.002, mix(ink, ground, 0.45), 0.95);
    if (arrow) {
      const [cy, long] = [y0 + height * 0.2, Math.min(0.9, width * 0.24)];
      pen.front('plaster', cx - long, cx + long, cy - 0.035, cy + 0.035, z + 0.003, ink, 0.95);
      const [tip, back] = [cx + arrow * (long + 0.2), cx + arrow * (long - 0.05)];
      pen.face('plaster', arrow > 0 ? [back, cy - 0.14, z + 0.0035, tip, cy, z + 0.0035, back, cy + 0.14, z + 0.0035] : [back, cy + 0.14, z + 0.0035, tip, cy, z + 0.0035, back, cy - 0.14, z + 0.0035], ink, 0.95);
    }
  } else if (trade) {
    const spec = TRADES[trade];
    const face = signs?.({ trade, say, band: seed, width: width * 0.86, height: height * 0.62 }) ?? null;
    ground = mix(shade(face?.board ?? spec.board, 0.9), wall, thin);
    pen.front('plaster', x0, x1, y0, y1, z + 0.001, ground, 0.95);
    if (detail < 3) {
      const t = Math.min(0.07, height * 0.05);
      const ink = mix(spec.ink, wall, 0.35);
      pen.front('plaster', x0 + t, x1 - t, y0 + t, y0 + 2 * t, z + 0.002, ink, 0.95);
      pen.front('plaster', x0 + t, x1 - t, y1 - 2 * t, y1 - t, z + 0.002, ink, 0.95);
    }
    if (face) lettering(pen, face, (x0 + x1) / 2, (y0 + y1) / 2 + height * 0.06, width * 0.86, height * 0.6, z + 0.003, 0xe6dccb);
    said = { face, board: face?.board ?? spec.board };
  } else {
    const [c0, c1, c2] = rng.pick(FADED).map((c) => mix(c, wall, thin + 0.12));
    ground = c0;
    pen.front('plaster', x0, x1, y0, y1, z + 0.001, c0, 0.95);
    const cut = y0 + height * rng.range(0.22, 0.34);
    pen.front('plaster', x0, x1, y0, cut, z + 0.002, c1, 0.95);
    if (detail < 3) {
      // Where a picture was, and the bars that lettering leaves when it goes.
      const s = rng.chance(0.5) ? x0 + width * 0.06 : x1 - width * 0.34;
      pen.front('plaster', s, s + width * 0.28, cut + height * 0.08, y1 - height * 0.08, z + 0.002, c2, 0.95);
      const a = s > (x0 + x1) / 2 - width * 0.2 ? x0 + width * 0.06 : x0 + width * 0.42;
      for (const [y, h, w] of [[0.72, 0.13, 0.5], [0.52, 0.09, 0.38]]) pen.front('plaster', a, a + width * w, y0 + height * y, y0 + height * (y + h), z + 0.002, c1, 0.95);
    }
  }
  if (detail >= 3) return said;
  // Where the paint has come off.
  for (let i = 0, n = rng.int(2, 4); i < n; i++) {
    let cx = x0 + width * rng.range(0.06, 0.94);
    const cy = y0 + height * (rng.chance(0.6) ? rng.range(0.02, 0.3) : rng.range(0.7, 0.96));
    const [rx, ry] = [width * rng.range(0.03, 0.12), height * rng.range(0.05, 0.16)];
    // The names of places have stayed legible.
    if (word) cx = cx < (x0 + x1) / 2 ? x0 + rx * 0.4 : x1 - rx * 0.4;
    const o = [];
    for (let k = 0; k < 7; k++) {
      const a = (Math.PI * 2 * (k + rng.range(-0.25, 0.25))) / 7;
      const q = rng.range(0.55, 1);
      o.push(Math.max(x0, Math.min(x1, cx + Math.cos(a) * rx * q)), Math.max(y0, Math.min(y1, cy + Math.sin(a) * ry * q)));
    }
    plate(pen, on.m === 'concrete' || on.m === 'brick' ? 'concrete' : 'plaster', o, z + 0.004, on.m === 'plaster' || on.m === 'plaster_stained' ? shade(on.c, 0.97) : 0xeee8da, 0.95);
  }
  return said;
}

/** What a coat of white paint on sheet metal or plastic comes to: the atlas has pure colours, boards have those of a painted surface. */
const PAINTED = 0xeae9e5;

/** A face of the sign atlas, as large as fits into width x height around (cx, cy). */
export function lettering(pen, face, cx, cy, width, height, z, tint = PAINTED, back = false) {
  const k = Math.min(width / face.width, height / face.height) / 2;
  const [w, h] = [face.width * k, face.height * k];
  const [u0, v0, u1, v1] = face.uv;
  const l = pen.layer('sign');
  l.room(4, 6);
  const { uShift, vShift } = pen;
  pen.uShift = pen.vShift = 0;
  const d = back ? -1 : 1;
  const i = pen.vertex(l, cx - w * d, cy - h, z, 0, 0, d, u0, v1, tint, 0.95);
  pen.vertex(l, cx + w * d, cy - h, z, 0, 0, d, u1, v1, tint, 0.95);
  pen.vertex(l, cx + w * d, cy + h, z, 0, 0, d, u1, v0, tint, 0.95);
  pen.vertex(l, cx - w * d, cy + h, z, 0, 0, d, u0, v0, tint, 0.95);
  pen.triangle(l, i, i + 1, i + 2);
  pen.triangle(l, i, i + 2, i + 3);
  pen.uShift = uShift;
  pen.vShift = vShift;
}

const PAPERS = [[0xe9c33a, 0xb8322a, 0xf6f0de], [0xd9e2e6, 0x23508e, 0xb8322a], [0xf0e9d2, 0x2d7d46, 0xe08a2a], [0xc94f7a, 0xf6f0de, 0x4a2a60], [0xe07b2e, 0xf8ecc8, 0x7a2018], [0xcfd8c0, 0x3a3a3a, 0xb23a34]];

/** Bills pasted side by side, the same few over and over, some half torn off. Colours and bars only: nothing to read. */
function bills(pen, { x0, x1, y0, y1 }, rng, detail, z) {
  const kinds = [rng.pick(PAPERS), rng.pick(PAPERS)];
  const w = rng.range(0.34, 0.5);
  const h = w * 1.4;
  const m = 'plaster';
  for (let row = 0, y = y1 - h; y > y0 - 0.02 && row < 2; row++, y -= h + 0.03) {
    for (let x = x0 + (row ? rng.range(0, 0.2) : 0); x + w <= x1 + 0.01; x += w + 0.015) {
      if (rng.chance(row ? 0.4 : 0.1)) continue;
      const [paper, bar, spot] = kinds[rng.chance(0.7) ? 0 : 1].map((c) => mix(c, 0xcfc6b4, 0.3));
      const slip = rng.range(-0.02, 0.02);
      if (rng.chance(0.22)) {
        // Torn off below.
        pen.face(m, [x, y + slip + h * 0.56, z, x + w * 0.35, y + slip + h * 0.38, z, x + w, y + slip + h * 0.5, z, x + w, y + slip + h, z, x, y + slip + h, z], paper, 0.95);
        continue;
      }
      pen.front(m, x, x + w, y + slip, y + slip + h, z, paper, 0.95);
      if (detail >= 2) continue;
      pen.front(m, x + w * 0.08, x + w * 0.92, y + slip + h * 0.74, y + slip + h * 0.92, z + 0.001, bar, 0.95);
      pen.front(m, x + w * 0.2, x + w * 0.8, y + slip + h * 0.3, y + slip + h * 0.66, z + 0.001, spot, 0.95);
    }
  }
}

/** Cable that hangs from hook to hook along a wall. `hooks`: x, y, x, y, ... @param {number} r its radius */
export function cable(pen, hooks, sag, z, detail, r = 0.006, c = 0x26262a) {
  const p = [hooks[0], hooks[1], z];
  for (let i = 0; i + 3 < hooks.length; i += 2) {
    const [xa, ya, xb, yb] = [hooks[i], hooks[i + 1], hooks[i + 2], hooks[i + 3]];
    const span = Math.hypot(xb - xa, yb - ya);
    if (span < 0.05) continue;
    // Upright stretches are clipped to the wall, level ones hang.
    const level = Math.abs(xb - xa) > Math.abs(yb - ya) && sag > 0;
    const n = level ? Math.max(2, Math.min(detail === 0 ? 4 : 3, Math.ceil(span / 0.7))) : 1;
    for (let k = 1; k <= n; k++) {
      const t = k / n;
      p.push(xa + (xb - xa) * t, ya + (yb - ya) * t - (level ? 4 * sag * t * (1 - t) : 0), z);
    }
  }
  if (p.length > 3) pen.wire(p, r, c, 0.9);
}

/**
 * Several cables that share their hooks and hang between them as each of them likes.
 * @param {Array<[number, number, number]>} hooks x, y, and metres in front of the wall @param {number} steps  pieces from hook to hook
 */
export function bundle(pen, hooks, n, rng, steps) {
  for (let i = 0; i < n; i++) {
    const [drop, out, sag] = [0.022 * i + rng.range(-0.01, 0.01), 0.009 * (i % 3), rng.range(0.015, 0.15)];
    const line = [];
    hooks.forEach(([x, y, z], k) => {
      if (k > 0) {
        const [a, b, c] = hooks[k - 1];
        const low = sag * Math.min(1, (x - a) / 2.4) * rng.range(0.6, 1.2);
        for (let q = 1; q < steps; q++) {
          const t = q / steps;
          line.push(a + (x - a) * t, b + (y - b) * t - drop - 4 * low * t * (1 - t), c + (z - c) * t + out);
        }
      }
      line.push(x, y - drop, z + out);
    });
    pen.wire(line, rng.range(0.004, 0.009), rng.pick([0x26262a, 0x26262a, 0x2e2e30, 0x4a4c50, 0x6a6660]), 0.9);
  }
}

/** Box with meters and the cables that lead to it. */
export function meterBoard(pen, x, y, n, c, up, rng, detail) {
  const w = 0.17 * n + 0.1;
  if (n > 1) pen.box('wood_painted', x - w / 2, x + w / 2, y - 0.05, y + 0.42, 0, 0.02, 0x8a7a62, F | L | R | T | D, 0.95);
  for (let i = 0; i < n; i++) {
    const cx = x - w / 2 + 0.05 + 0.17 * (i + 0.5);
    const h = 0.26 + ((i * 7) % 3) * 0.03;
    pen.box('metal_painted', cx - 0.07, cx + 0.07, y + 0.05, y + 0.05 + h, 0.02, 0.065, i % 2 ? shade(c, 0.85) : c, F | L | R | T | D, 0.95);
    if (detail < 2) pen.front('glass', cx - 0.045, cx + 0.045, y + 0.05 + h * 0.5, y + 0.05 + h * 0.85, 0.067, WHITE, 0.95);
    cable(pen, [cx, y + 0.05 + h, cx + rng.range(-0.05, 0.05), (y + h + up) / 2, cx + rng.range(-0.05, 0.05), up], 0, 0.015 + i * 0.004, detail);
  }
  return w;
}
