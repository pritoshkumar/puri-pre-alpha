// Roofs. Pitched ones are height fields over the outline, so gables, verges and eaves follow any footprint without gaps:
// either ranges parallel to the street front, or, on convex plots that stand free, equal slopes rising from every wall.

import { signedArea } from '../shared/polygon.js';
import { Rng } from '../shared/rng.js';
import { triangulate } from '../shared/triangulate.js';
import { ALL, B, D, F, L, R, T, isSliver, place, shade, wallFrame } from './pen.js';
import { depthBehind, insetRing } from './plan.js';
import { drawHoarding } from './boards.js';
import { dish } from './elements.js';
import { BRICK } from './skin.js';

const WHITE = 0xffffff;

const PITCH = { tile: 0.47, thatch: 0.72, sheet: 0.2 };
const EAVES = { tile: 0.42, thatch: 0.5, sheet: 0.35 };
const THICK = { tile: 0.075, thatch: 0.2, sheet: 0.025 };
const SKIN = { tile: 'roof_tile', thatch: 'roof_thatch', sheet: 'metal_sheet' };

/** Part of a flat [x, z] polygon where a*x + b*z + c >= 0. */
function clip(points, a, b, c) {
  const out = [];
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const p = points[j];
    const q = points[i];
    const dp = a * p[0] + b * p[1] + c;
    const dq = a * q[0] + b * q[1] + c;
    if (dp >= 0 !== dq >= 0) {
      const t = dp / (dp - dq);
      out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
    }
    if (dq >= 0) out.push(q);
  }
  return out.length >= 3 ? out : null;
}

/** What a pitched roof lies on: the whole house, or the upper storeys where the verandah in front has a roof of its own. */
function seat(plan, p, step) {
  const { body, walls: all, holes } = plan;
  if (!step) return { body, holes, walls: all, main: p.main ?? all.reduce((a, b) => (b.L > a.L ? b : a)), first: 0, sides: null };
  const { ring, walls: sides } = step;
  const walls = ring.map((a, i) => {
    const b = ring[(i + 1) % ring.length];
    // Without the corners that the plan has worked out in the frame of the wall: here there are others.
    return { ...(sides[i] < 0 ? p.main : all[sides[i]]), i, f: wallFrame(a, b), L: Math.hypot(b[0] - a[0], b[1] - a[1]), lx: null, lz: null, next: null };
  });
  return { body: ring, holes: [], walls, main: walls[sides.indexOf(-1)], first: body.length, sides };
}

/**
 * Shape of a pitched roof.
 * @returns {{kind: string, m: string, frame: object, y: number, k: number, thick: number, outer: Array<[number, number]>,
 *   base: {body: Array<[number, number]>, holes: any[], walls: any[], main: any, first: number, sides: number[] | null}, pieces: Array<{frame: object, pts: Array<[number, number]>, y: number, k: number}>, breaks: number[], height: (x: number, z: number) => number,
 *   crown: number}} pieces are planes y + k * z in their own frame; `height` takes points of the main frame; wall i of `base` is
 *   strip base.first + i of the layout and, on a stepped house, lies on wall base.sides[i] of the plan (-1: the front set back)
 */
export function pitchedRoof(plan, p, mass) {
  const { top } = mass;
  const kind = p.roof;
  const base = seat(plan, p, mass.step);
  const w = base.main;
  const depth = depthBehind(base, w);
  const over = base.walls.map((s) => (s.kind === 'party' ? 0 : s.kind === 'slot' ? 0.05 : s === w ? EAVES[kind] : Math.min(EAVES[kind] * 0.6, s.clear * 0.3)));
  const outer = insetRing(base.body, over.map((o) => -o)) ?? base.body;
  const local = (f) => outer.map(([x, z]) => [(x - f.ox) * f.ux + (z - f.oz) * f.uz, (x - f.ox) * f.nx + (z - f.oz) * f.nz]);
  const common = { kind, m: SKIN[kind], thick: THICK[kind], frame: w.f, base, outer, over, wallTop: top };

  if (p.hip && kind !== 'sheet' && convex(base.body) && base.body.length <= 8) {
    const k = PITCH[kind] * 0.92;
    const frames = outer.map((q, i) => wallFrame(q, outer[(i + 1) % outer.length]));
    const y = top - k * Math.min(...over);
    const inside = (f, x, z) => -((x - f.ox) * f.nx + (z - f.oz) * f.nz);
    const pieces = [];
    let crown = y;
    frames.forEach((f, i) => {
      let pts = local(f);
      frames.forEach((g, j) => {
        if (i === j || !pts) return;
        // distance to edge j minus distance to edge i, as a plane in the frame of edge i
        const o = inside(g, f.ox, f.oz);
        const gx = -(f.ux * g.nx + f.uz * g.nz);
        const gz = -(f.nx * g.nx + f.nz * g.nz) + 1;
        pts = clip(pts, gx, gz, o);
      });
      if (!pts) return;
      pieces.push({ frame: f, pts, y, k: -k });
      for (const [, z] of pts) crown = Math.max(crown, y - k * z);
    });
    const height = (x, z) => {
      const [wx, wz] = place(w.f, x, z);
      return y + k * Math.min(...frames.map((f) => inside(f, wx, wz)));
    };
    return { ...common, y, k, pieces, breaks: [], height, crown, hip: true };
  }

  // The slopes start at the wall that stands farthest out, not at the entrance: wings may project in front of it.
  let start = 0;
  for (const [x, z] of base.body) start = Math.max(start, (x - w.f.ox) * w.f.nx + (z - w.f.oz) * w.f.nz);
  if (start < 0.25) start = 0;
  const whole = depth + start;
  const k = PITCH[kind] * (kind === 'sheet' && whole > 7 ? 0.8 : 1);
  // Sheet roofs of small sheds fall one way, to the street or away from it; everything else has ridges.
  const single = kind === 'sheet' && whole < 6.5;
  const back = single && p.seed % 3 === 0 ? -1 : 1;
  const ranges = single ? 1 : Math.max(1, Math.round(whole / (kind === 'thatch' ? 7.5 : 6.4)));
  const span = whole / ranges;
  const breaks = [];
  if (!single) for (let i = 1; i < ranges * 2; i++) breaks.push(start - (i * span) / 2);
  const profile = (z) => {
    if (single) return back > 0 ? (start - z) * k : (z + depth) * k;
    if (z >= start) return (start - z) * k;
    if (z <= -depth) return (z + depth) * k;
    const t = ((start - z) % span) / span;
    return Math.min(t, 1 - t) * span * k;
  };
  const pts = local(w.f);
  const edges = [Infinity, ...breaks, -Infinity];
  const pieces = [];
  let crown = top;
  for (let i = 0; i + 1 < edges.length; i++) {
    let part = pts;
    if (edges[i] !== Infinity) part = clip(part, 0, -1, edges[i]);
    if (part && edges[i + 1] !== -Infinity) part = clip(part, 0, 1, -edges[i + 1]);
    if (!part) continue;
    const down = single ? back > 0 : i % 2 === 0;
    const z0 = edges[i] === Infinity ? start : edges[i];
    const y = top + profile(z0) + (down ? k : -k) * z0;
    pieces.push({ frame: w.f, pts: part, y, k: down ? -k : k });
    for (const [, z] of part) crown = Math.max(crown, top + profile(z));
  }
  return { ...common, y: top, k, pieces, breaks, height: (_, z) => top + profile(z), crown, hip: false };
}

function convex(ring) {
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % n];
    const c = ring[(i + 2) % n];
    if ((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) < 0) return false;
  }
  return true;
}

/** One plane of a roof, seen from above (or from below with `under`). v runs up the slope, so tiles lie the right way. */
function plane(pen, m, piece, c, under = false, lift = 0, ao = 1) {
  const { frame: f, pts, y, k } = piece;
  if (Math.abs(signedArea(pts)) < 1e-4) return;
  const { points, indices } = pts.length === 3 ? { points: pts, indices: signedArea(pts) > 0 ? [0, 1, 2] : [0, 2, 1] } : triangulate([pts]);
  pen.frame(f);
  const s = Math.sqrt(1 + k * k);
  const l = pen.layer(m);
  l.room(points.length, indices.length);
  const base = l.v;
  const flip = k > 0 ? -1 : 1;
  const up = under ? -1 : 1;
  for (const [x, z] of points) pen.vertex(l, x, y + k * z + lift, z, 0, up / s, (-k / s) * up, x * flip, -flip * z * s, c, ao);
  // As in the world, positive (x, z) area faces down.
  const cw = under ? 0 : 1;
  for (let i = 0; i < indices.length; i += 3) {
    if (!isSliver(points[indices[i]], points[indices[i + 1]], points[indices[i + 2]])) pen.triangle(l, base + indices[i], base + indices[i + 1 + cw], base + indices[i + 2 - cw]);
  }
}

/** Split a line in the main frame at the ridges and valleys it crosses; returns parameters 0 .. 1. */
function splits(a, b, breaks) {
  const out = [0];
  if (Math.abs(b[1] - a[1]) > 1e-6) for (const z of breaks) {
    const t = (z - a[1]) / (b[1] - a[1]);
    if (t > 1e-4 && t < 1 - 1e-4) out.push(t);
  }
  out.push(1);
  return out.sort((p, q) => p - q);
}

/**
 * @param {object} roof from pitchedRoof()
 * @param {number} lod
 * @param {{wall: (i: number) => {m: string, c: number}, c: number, under: number}} paint `wall` takes the walls of roof.base
 */
export function drawPitched(pen, roof, lod, paint) {
  const { frame: f, outer, thick, breaks } = roof;
  const { body, walls } = roof.base;
  for (const piece of roof.pieces) plane(pen, roof.m, piece, paint.c);
  const toMain = ([x, z]) => [(x - f.ox) * f.ux + (z - f.oz) * f.uz, (x - f.ox) * f.nx + (z - f.oz) * f.nz];

  // Walls up to the underside of the roof.
  const n = body.length;
  for (let i = 0; i < n; i++) {
    const a = toMain(body[i]);
    const b = toMain(body[(i + 1) % n]);
    const wall = walls[i];
    const cuts = roof.hip ? [0, 1] : splits(a, b, breaks);
    const heights = cuts.map((t) => roof.height(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t));
    if (Math.max(...heights) < roof.wallTop + 0.01) continue;
    const { m, c } = paint.wall(i);
    pen.frame(wall.f);
    // From the left end (corner i + 1) to the right.
    const flat = [];
    for (let k = cuts.length - 1; k >= 0; k--) flat.push([wall.L * (1 - cuts[k]), Math.max(roof.wallTop, heights[k])]);
    for (let k = 0; k + 1 < flat.length; k++) {
      const [x0, y0] = flat[k];
      const [x1, y1] = flat[k + 1];
      if (y0 < roof.wallTop + 0.005 && y1 < roof.wallTop + 0.005) continue;
      const pts = [x0, roof.wallTop, 0, x1, roof.wallTop, 0];
      if (y1 > roof.wallTop + 0.005) pts.push(x1, y1, 0);
      if (y0 > roof.wallTop + 0.005) pts.push(x0, y0, 0);
      pen.face(m, pts, c, 0.85);
    }
  }
  if (lod >= 2) return;

  // Edge of the covering, and its underside where it sticks out.
  pen.frame(f);
  const edge = roof.kind === 'thatch' ? 'roof_thatch' : roof.kind === 'sheet' ? 'metal_sheet' : 'roof_tile';
  for (let i = 0; i < n; i++) {
    const p = toMain(outer[i]);
    const q = toMain(outer[(i + 1) % n]);
    const a = toMain(body[i]);
    const b = toMain(body[(i + 1) % n]);
    const out = roof.over[i] > 0.02;
    // Against a neighbour the edge shows only where the eaves beside it stick out.
    if (!out && walls[i].kind === 'party' && roof.over[(i + 1) % n] <= 0.02 && roof.over[(i + n - 1) % n] <= 0.02) continue;
    const cuts = roof.hip ? [0, 1] : splits(p, q, breaks);
    for (let k = 0; k + 1 < cuts.length; k++) {
      const at = (s, e, t) => [s[0] + (e[0] - s[0]) * t, s[1] + (e[1] - s[1]) * t];
      const p0 = at(p, q, cuts[k]);
      const p1 = at(p, q, cuts[k + 1]);
      const y0 = roof.height(...p0);
      const y1 = roof.height(...p1);
      // Seen from outside, the end of the edge is on the left.
      pen.face(edge, [p1[0], y1 - thick, p1[1], p0[0], y0 - thick, p0[1], p0[0], y0, p0[1], p1[0], y1, p1[1]], shade(paint.c, 0.85), 0.8);
      if (!out || lod > 0) continue;
      const w0 = at(a, b, cuts[k]);
      const w1 = at(a, b, cuts[k + 1]);
      const h0 = roof.height(...w0);
      const h1 = roof.height(...w1);
      pen.face(roof.kind === 'sheet' ? 'metal_sheet' : 'wood', [w0[0], h0 - thick, w0[1], p0[0], y0 - thick, p0[1], p1[0], y1 - thick, p1[1], w1[0], h1 - thick, w1[1]], paint.under, [0.35, 0.6, 0.6, 0.35]);
      // Rafter ends along the eaves.
      const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
      if (Math.abs(y1 - y0) < 0.02 * len && len > 0.8) {
        const count = Math.round(len / 0.55);
        for (let r = 0; r < count; r++) {
          const t = (r + 0.5) / count;
          const o = at(p0, p1, t);
          const v = at(w0, w1, t);
          const yo = y0 + (y1 - y0) * t - thick - 0.035;
          const yv = h0 + (h1 - h0) * t - thick - 0.035;
          pen.rod('wood', v[0], yv, v[1], v[0] + (o[0] - v[0]) * 0.94, yv + (yo - yv) * 0.94, v[1] + (o[1] - v[1]) * 0.94, 0.032, 4, WHITE, 0.55, 0.032, 1);
        }
      }
    }
  }
  if (lod > 0 || roof.kind === 'sheet') return;

  // Ridge tiles.
  pen.frame(f);
  const pts = outer.map(toMain);
  breaks.forEach((z, i) => {
    if (i % 2 === 1) return;
    const xs = [];
    for (let a = 0, b = pts.length - 1; a < pts.length; b = a++) {
      if (pts[a][1] > z !== pts[b][1] > z) xs.push(pts[a][0] + ((z - pts[a][1]) / (pts[b][1] - pts[a][1])) * (pts[b][0] - pts[a][0]));
    }
    xs.sort((a, b) => a - b);
    const y = roof.height(0, z);
    for (let k = 0; k + 1 < xs.length; k += 2) pen.rod(roof.m, xs[k], y, z, xs[k + 1], y, z, roof.kind === 'thatch' ? 0.13 : 0.085, 5, shade(paint.c, 0.92), 0.95, undefined, 1);
  });
  if (roof.hip) {
    // Every line where two slopes meet, once.
    const seen = new Set();
    for (const piece of roof.pieces) {
      const world = piece.pts.map(([x, z]) => [...place(piece.frame, x, z), piece.y + piece.k * z]);
      world.forEach((a, i) => {
        const b = world[(i + 1) % world.length];
        if (a[2] < roof.y + 0.02 && b[2] < roof.y + 0.02) return;
        const key = (v) => `${v[0].toFixed(1)},${v[1].toFixed(1)}`;
        const id = [key(a), key(b)].sort().join(' ');
        if (seen.has(id) || Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.1) return;
        seen.add(id);
        const [p, q] = [toMain(a), toMain(b)];
        pen.rod(roof.m, p[0], a[2], p[1], q[0], b[2], q[1], roof.kind === 'thatch' ? 0.12 : 0.08, 5, shade(paint.c, 0.92), 0.95);
      });
    }
  }
}

/** Low roof over the verandah in front of a set-back upper storey. */
export function drawLeanTo(pen, plan, p, mass, lod, paint) {
  const w = p.main;
  const { depth, from } = mass.step;
  const y0 = mass.y[from] - 0.02;
  const over = 0.4;
  const k = 0.42;
  const { lz, lx } = w;
  // Ends of the strip on the two side walls.
  const n = plan.body.length;
  const at = (i) => {
    // Follow the neighbouring wall from the corner of the front to the depth of the verandah.
    let a = [lx[i], lz[i]];
    let j = i;
    const dir = i === w.i ? n - 1 : 1;
    for (let guard = 0; guard < n; guard++) {
      j = (j + dir) % n;
      const b = [lx[j], lz[j]];
      if (b[1] <= -depth) return a[0] + ((-depth - a[1]) / (b[1] - a[1])) * (b[0] - a[0]);
      a = b;
    }
    return a[0];
  };
  const left = (w.i + 1) % n;
  const xl = at(left);
  const xr = at(w.i);
  const pts = [[0, over], [w.L, over], [w.L, 0], [xr, -depth], [xl, -depth], [0, 0]];
  const y = y0;
  pen.frame(w.f);
  plane(pen, 'roof_tile', { frame: w.f, pts, y, k: -k }, paint.c);
  const back = y + k * depth;
  for (const side of [0, 1]) {
    const x = side ? w.L : 0;
    const xb = side ? xr : xl;
    const c = paint.wall(side ? (w.i + n - 1) % n : left);
    if (side) pen.face(c.m, [x, y0, 0, xb, y0, -depth, xb, back, -depth], c.c, 0.8);
    else pen.face(c.m, [xb, y0, -depth, x, y0, 0, xb, back, -depth], c.c, 0.8);
  }
  if (lod >= 2) return;
  const e = y - k * over;
  pen.front('roof_tile', 0, w.L, e - 0.07, e, over, shade(paint.c, 0.85), 0.8);
  pen.face('roof_tile', [0, y - 0.07, 0, 0, e - 0.07, over, 0, e, over, 0, y, 0], shade(paint.c, 0.85), 0.7);
  pen.face('roof_tile', [w.L, e - 0.07, over, w.L, y - 0.07, 0, w.L, y, 0, w.L, e, over], shade(paint.c, 0.85), 0.7);
  if (lod > 0) return;
  pen.face('wood', [0, y - 0.07, 0, w.L, y - 0.07, 0, w.L, e - 0.07, over, 0, e - 0.07, over], paint.under, [0.35, 0.35, 0.6, 0.6]);
  const count = Math.round(w.L / 0.5);
  for (let r = 0; r < count; r++) {
    const x = (w.L * (r + 0.5)) / count;
    pen.rod('wood', x, y - 0.1, 0, x, e - 0.09, over * 0.94, 0.03, 4, WHITE, 0.55, 0.03, 1);
  }
}

// --- things on a terrace ---------------------------------------------------------------------------------------------

/** Metres by which the tin over a stair head falls. */
export const FALL = 0.8;
const TANKS = [0x2b2d31, 0x2f5fa6, 0xeeeee8];
const RUST = [0xffffff, 0xd9c4ae, 0xb98d6c, 0x9fb4c0];

/** Triangles of each kind of box at LOD 2. */
export const FAR_COST = { stair: 10, stand: 0, tank: 8, shed: 10, hoarding: 4 };

/**
 * @param {{room?: number, stair: {m: string, c: number}, signs?: Function, out?: {labels: any[]}}} paint  room: triangles that may be used at LOD 2; stair:
 *   finish of the stair head; signs: lettering for a hoarding; out: takes its label
 */
export function drawBoxes(pen, plan, p, mass, lod, paint) {
  if (!p.main) return;
  pen.frame(p.main.f);
  let { room = Infinity } = paint;
  for (const b of mass.boxes) {
    const cx = (b.x0 + b.x1) / 2;
    const cz = (b.z0 + b.z1) / 2;
    if (room < FAR_COST[b.kind]) continue;
    room -= FAR_COST[b.kind];
    if (b.kind === 'hoarding') drawHoarding(pen, b, lod, p.address, paint.signs, paint.out);
    else if (b.tin) tower(pen, p, b, lod, paint.stair);
    else if (b.kind === 'stair') {
      const { m: skin, c } = paint.stair;
      pen.lay(skin === 'plaster_stained' ? { v0: b.y0, vs: 3 / (b.y1 - b.y0 + 0.2) } : null);
      pen.front(skin, b.x0, b.x1, b.y0, b.y1, b.z1, c, 0.8, 0.95);
      pen.left(skin, b.x0, b.z0, b.z1, b.y0, b.y1, c, 0.8, 0.95);
      pen.right(skin, b.x1, b.z0, b.z1, b.y0, b.y1, c, 0.8, 0.95);
      pen.back(skin, b.x0, b.x1, b.y0, b.y1, b.z0, c, 0.8, 0.95);
      pen.lay(null);
      const o = b.over;
      if (lod < 2) pen.box('concrete', b.x0 - o, b.x1 + o, b.y1, b.y1 + 0.1, b.z0 - o, b.z1 + o, WHITE, lod === 0 ? ALL : F | L | R | T | D, 0.95);
      else pen.top('roof_terrace', b.x0, b.x1, b.z0, b.z1, b.y1, WHITE);
      if (lod < 2) {
        const x = cx - 0.4;
        pen.front('wood_painted', x, x + 0.8, b.y0, b.y0 + 1.95, b.z1 + 0.03, p.palette.door, 0.85);
      }
    } else if (b.kind === 'stand') {
      if (lod === 2) continue; // The tank reaches down to the roof instead.
      const brick = b.m === 'brick';
      if (b.y1 - b.y0 < 0.4 || lod === 1 || brick) {
        pen.box(brick ? 'brick' : 'concrete', b.x0, b.x1, b.y0, b.y1 - (brick ? 0.08 : 0), b.z0, b.z1, brick ? BRICK : WHITE, F | B | L | R, 0.85);
        if (brick) pen.box('concrete', b.x0 - 0.05, b.x1 + 0.05, b.y1 - 0.08, b.y1, b.z0 - 0.05, b.z1 + 0.05, WHITE, lod === 0 ? ALL : F | L | R | T, 0.9);
      } else {
        pen.box('concrete', b.x0, b.x1, b.y1 - 0.12, b.y1, b.z0, b.z1, WHITE, ALL, 0.9);
        const t = 0.1;
        for (const [x, z] of [[b.x0, b.z0], [b.x1 - 2 * t, b.z0], [b.x1 - 2 * t, b.z1 - 2 * t], [b.x0, b.z1 - 2 * t]]) pen.box('concrete', x, x + 2 * t, b.y0, b.y1 - 0.12, z, z + 2 * t, WHITE, F | B | L | R, 0.85);
      }
    } else if (b.kind === 'shed') shed(pen, p, b, lod);
    else {
      const c = TANKS[b.colour];
      const r = (b.x1 - b.x0) / 2;
      const h = b.y1 - b.y0;
      const stand = mass.boxes.find((q) => q.kind === 'stand' && q.x0 < cx && q.x1 > cx && q.z0 < cz && q.z1 > cz && Math.abs(q.y1 - b.y0) < 0.2);
      if (lod === 2) pen.box('plastic', cx - r * 0.89, cx + r * 0.89, stand ? stand.y0 : b.y0, b.y1 - h * 0.08, cz - r * 0.89, cz + r * 0.89, c, F | B | L | R, 1);
      else if (lod === 1) pen.round('plastic', cx, cz, [r, b.y0, r, b.y0 + h * 0.84, r * 0.42, b.y1, 0, b.y1], 6, c);
      else {
        const at = (k, t) => [r * k, b.y0 + h * t];
        pen.round('plastic', cx, cz, [...at(1, 0), ...at(0.965, 0.84), ...at(0.42, 0.96), ...at(0, 1.01)], 8, c);
        // Outlet that runs down to the terrace.
        const x = cx + r * 0.72;
        if (stand) pen.rod('plastic', x, stand.y0, b.z1 + 0.07, x, b.y0 + 0.14, b.z1 + 0.07, 0.02, 3, 0xe6e4dc, 0.9);
      }
    }
  }
}

/** Stair head under a roof of corrugated sheet that falls to one side, so that its slope stands against the sky. */
function tower(pen, p, b, lod, { m: skin, c }) {
  const m = skin === 'plaster_stained' ? 'plaster' : skin;
  const tint = [0xb98d6c, 0x7fa7c4, 0xd9c4ae, 0x8fae9a][(p.seed >> 5) % 4];
  const right = p.seed & 16;
  const [yl, yr] = right ? [b.y1, b.y1 - FALL] : [b.y1 - FALL, b.y1];
  pen.face(m, [b.x0, b.y0, b.z1, b.x1, b.y0, b.z1, b.x1, yr, b.z1, b.x0, yl, b.z1], c, [0.8, 0.8, 0.95, 0.95]);
  pen.face(m, [b.x1, b.y0, b.z0, b.x0, b.y0, b.z0, b.x0, yl, b.z0, b.x1, yr, b.z0], c, [0.8, 0.8, 0.95, 0.95]);
  pen.left(m, b.x0, b.z0, b.z1, b.y0, yl, c, 0.8, 0.95);
  pen.right(m, b.x1, b.z0, b.z1, b.y0, yr, c, 0.8, 0.95);
  const o = lod < 2 ? Math.max(b.over, 0.05) * 1.5 : 0;
  const k = ((yr - yl) / (b.x1 - b.x0)) * o;
  const [x0, x1, z0, z1, y0, y1] = [b.x0 - o, b.x1 + o, b.z0 - o, b.z1 + o, yl - k + 0.02, yr + k + 0.02];
  pen.face('metal_sheet', [x0, y0, z1, x1, y1, z1, x1, y1, z0, x0, y0, z0], tint, 0.98);
  if (lod === 2) return;
  // Its edge towards the street, and its underside where it sticks out.
  pen.face('metal_sheet', [x0, y0 - 0.07, z1, x1, y1 - 0.07, z1, x1, y1, z1, x0, y0, z1], shade(tint, 0.8), 0.85);
  if (lod === 0) pen.face('metal_sheet', [x0, y0 - 0.02, z0, x1, y1 - 0.02, z0, x1, y1 - 0.02, z1, x0, y0 - 0.02, z1], shade(tint, 0.6), 0.6);
  const x = (b.x0 + b.x1) / 2 - 0.4;
  pen.front('wood_painted', x, x + 0.8, b.y0, b.y0 + 1.95, b.z1 + 0.03, p.palette.door, 0.85);
}

/** Room of corrugated sheet on a terrace: a lean-to roof on poles, closed on three sides. */
function shed(pen, p, b, lod) {
  const m = 'metal_sheet';
  const [c, c2] = [RUST[p.seed % 4], RUST[(p.seed >> 3) % 4]];
  const low = b.y1 - 0.38;
  const o = 0.14;
  // The roof falls away from the street.
  if (lod < 2) pen.face(m, [b.x0 - o, b.y1, b.z1 + o, b.x1 + o, b.y1, b.z1 + o, b.x1 + o, low, b.z0 - o, b.x0 - o, low, b.z0 - o], c, 0.98);
  else pen.face(m, [b.x0, b.y1, b.z1, b.x1, b.y1, b.z1, b.x1, low, b.z0, b.x0, low, b.z0], c, 0.98);
  if (lod === 0) pen.face(m, [b.x0 - o, low - 0.015, b.z0 - o, b.x1 + o, low - 0.015, b.z0 - o, b.x1 + o, b.y1 - 0.015, b.z1 + o, b.x0 - o, b.y1 - 0.015, b.z1 + o], shade(c, 0.7), 0.6);
  pen.back(m, b.x0, b.x1, b.y0, low, b.z0, c2, 0.8);
  pen.face(m, [b.x0, b.y0, b.z0, b.x0, b.y0, b.z1, b.x0, b.y1, b.z1, b.x0, low, b.z0], c2, 0.85);
  pen.face(m, [b.x1, b.y0, b.z1, b.x1, b.y0, b.z0, b.x1, low, b.z0, b.x1, b.y1, b.z1], c2, 0.85);
  const half = (b.x0 + b.x1) / 2;
  if (lod === 2) {
    pen.front(m, b.x0, b.x1, b.y0, b.y1, b.z1, shade(c2, 0.75), 0.7);
    return;
  }
  // Half of the front is open and dark.
  pen.front(m, b.x0, half, b.y0, b.y1 - 0.06, b.z1, c2, 0.85);
  pen.front('interior_dark', half, b.x1, b.y0, b.y1 - 0.06, b.z1 - 0.12, WHITE, 0.6);
  if (lod === 0) for (const x of [half, b.x1 - 0.04]) pen.box('wood', x, x + 0.06, b.y0, b.y1 - 0.04, b.z1 - 0.05, b.z1 + 0.01, WHITE, F | L | R, 0.9);
}

const LAUNDRY = [0xb8453f, 0xf0ead8, 0x3f689a, 0xdba545, 0x7a4a7c, 0x4f8a6e, 0xf4f4f0, 0xcf8a9f, 0xa6c2d4, 0xd4744a, 0xe6dccb];

/** Dishes, washing, antennas and the bars of columns that wait for another storey. */
export function drawThings(pen, p, mass, lod) {
  if (!p.main || mass.things.length === 0) return;
  pen.frame(p.main.f);
  for (const q of mass.things) {
    const rng = new Rng(q.seed);
    const { x, z, y, h } = q;
    switch (q.kind) {
      case 'dish':
        dish(pen, x, z, y, h, lod);
        break;
      case 'stub': {
        const w = 0.11;
        pen.box('concrete', x - w, x + w, y, y + h, z - w, z + w, WHITE, F | B | L | R | T, 0.95);
        for (const [dx, dz] of lod === 0 ? [[-0.07, -0.07], [0.07, -0.07], [0.07, 0.07], [-0.07, 0.07]] : [[-0.06, 0], [0.06, 0]]) {
          pen.wire([x + dx, y + h, z + dz, x + dx + rng.range(-0.06, 0.06), y + h + rng.range(0.45, 0.95), z + dz + rng.range(-0.06, 0.06)], 0.008, 0x7a4c36, 0.95);
        }
        break;
      }
      case 'line': {
        const { x1 } = q;
        for (const at of [x, x1]) pen.wire([at, y, z, at, y + h + 0.06, z], 0.016, 0x7d7a70, 0.95);
        const sag = 0.05 + (x1 - x) * 0.012;
        const drop = (at) => y + h - 4 * sag * ((at - x) / (x1 - x)) * (1 - (at - x) / (x1 - x));
        const n = lod === 0 ? 6 : 3;
        pen.wire(Array.from({ length: n + 1 }, (_, i) => x + ((x1 - x) * i) / n).flatMap((at) => [at, drop(at), z]), 0.004, 0xd8d6cc, 0.95);
        for (let at = x + rng.range(0.1, 0.4); at < x1 - 0.5;) {
          const w = Math.min(x1 - at - 0.05, q.long ? rng.range(0.95, 1.3) : rng.range(0.35, 1.05));
          const long = q.long ? rng.range(1.1, 1.6) : rng.range(0.45, 0.95);
          const c = rng.pick(LAUNDRY);
          const [ya, yb] = [drop(at), drop(at + w)];
          const lift = rng.range(-0.05, 0.12);
          pen.face('fabric', [at + 0.01, ya - long, z + lift, at + w - 0.02, yb - long * rng.range(0.94, 1.04), z + lift * 0.7, at + w, yb, z, at, ya, z], c, [0.9, 0.9, 1, 1]);
          at += w + rng.range(0.04, 0.5);
        }
        break;
      }
      case 'antenna': {
        const steel = 0x9b9f9f;
        pen.wire([x, y, z, x, y + h, z], 0.015, steel, 0.95);
        if (lod > 0) {
          pen.wire([x - 0.5, y + h - 0.12, z, x + 0.5, y + h - 0.12, z], 0.012, steel, 0.95);
          break;
        }
        // Boom with its elements across it, turned away from the street.
        const [s, t] = [Math.cos(q.seed), Math.sin(q.seed)];
        const long = 0.62;
        pen.wire([x - s * long, y + h - 0.1, z - t * long, x + s * long, y + h - 0.1, z + t * long], 0.01, steel, 0.95);
        for (let i = 0; i < 6; i++) {
          const k = -long + (2 * long * i) / 5;
          const half = 0.34 - i * 0.03;
          pen.wire([x + s * k - t * half, y + h - 0.1, z + t * k + s * half, x + s * k + t * half, y + h - 0.1, z + t * k - s * half], 0.005, steel, 0.95);
        }
        break;
      }
      default:
    }
  }
}

/** Flat roof surface. `ring` in world coordinates. */
export function drawTerrace(pen, rings, y, c, ao = 0.95) {
  const { points, indices } = rings.length === 1 && rings[0].length === 3 ? { points: rings[0], indices: [0, 1, 2] } : triangulate(rings);
  pen.worldCap('roof_terrace', points, indices, y, c, true, ao);
}

