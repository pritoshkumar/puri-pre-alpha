// Shops at street level: a shallow shaded interior with goods behind a counter, rolling shutters up, half down or shut,
// boards at several heights, awnings of cloth, tarpaulin and sheet, and the platform in front with what stands on it. What
// is where has been settled in shops.js; the goods are drawn in goods.js. The counter fills the whole opening, so the wall
// of colliders in front of a shop is something people see.

import { D, F, L, R, T, mix, shade, sideFrame } from './pen.js';
import { drawAside, drawBack, drawCounter, drawHanging, drawHangingInside, drawProp } from './goods.js';
import { drawBoard, drawCounterPlate } from './boards.js';
import { GOODS, Porch, Room } from './light.js';
import { COUNTER, HEM, shelvesOf } from './shops.js';
import { TRADES } from './trades.js';
import { drawMouth, rolledCurtain, scallops } from './shop_surround.js';
import { reveal } from './wall.js';
import { fringe, streak } from './weather.js';
import { Rng } from '../shared/rng.js';

const WHITE = 0xffffff;
/** Paint of the rooms: grey-green, brown, dirty blue, dirty cream, all darkened by years of smoke and hands. */
const INSIDE = [0x6d7566, 0x77786a, 0x6b5a48, 0x7d6a54, 0x56697a, 0x5a6f72, 0x857a66];
const SUN = 0xd2cbbb;
const RUSTY = 0x7d4c30;

/** Corrugated curtain from y0 up, with its guides, bottom bar and hasps; mud on its foot and rust below its roll. */
function curtain(pen, x0, x1, y0, y1, floor, z, c, detail, shut, wear, rng) {
  pen.front('shutter', x0, x1, y0, y1, z, c, 0.72, 0.6);
  if (detail >= 3) return;
  if (detail < 2) {
    const skin = [{ y0, y1, m: 'shutter', lo: c, hi: c, aoLo: 0.72, aoHi: 0.6 }];
    if (shut) fringe(pen, skin, x0 + 0.05, x1 - 0.05, y0, 1, 0.3 + wear * 0.5, 0.3 + wear * 0.45, rng, 0.3, () => 0.8, [true, true], z + 0.003);
    for (let i = 0, n = Math.round(1 + wear * 3); i < n; i++) streak(pen, skin, rng.range(x0 + 0.15, x1 - 0.15), y1, rng.range(0.05, 0.16), (y1 - y0) * rng.range(0.25, 0.8), 0.35 + wear * 0.4, z + 0.004, RUSTY);
  }
  for (const [a, b] of [[x0, x0 + 0.06], [x1 - 0.06, x1]]) pen.box('metal_painted', a, b, floor, y1, z, z + 0.05, shade(c, 0.72), F | L | R, 0.8);
  pen.box('metal_painted', x0 + 0.06, x1 - 0.06, y0 + (shut ? 0.02 : -0.02), y0 + (shut ? 0.11 : 0.06), z, z + 0.035, shade(c, 0.8), F | T | D, 0.8);
  if (detail >= 2 || !shut) return;
  const mid = (x0 + x1) / 2;
  for (const x of [mid - (x1 - x0) * 0.32, mid + (x1 - x0) * 0.32]) pen.box('metal_bare', x - 0.05, x + 0.05, y0 + 0.05, y0 + 0.13, z + 0.035, z + 0.06, WHITE, F | T | L | R | D, 0.95);
  pen.box('metal_bare', mid - 0.09, mid + 0.09, y0 + 0.62, y0 + 0.645, z, z + 0.04, WHITE, F | T | D, 0.95);
}

/** How much of the daylight an awning and the goods keep out of a shop, 0 to 1. */
const coverOf = (shop) => (shop.kind === 'half' ? 1 : 0.3 + 0.7 * Math.min(1, (shop.awning?.depth ?? 0) / 1.1));

/** A lamp in one of six shops: a bulb on its wire, or a tube on the back wall. Where it hangs, in the frame of the wall. */
function lampOf(o, rng) {
  const mid = (o.x0 + o.x1) / 2;
  const off = (o.x1 - o.x0) * 0.22;
  return rng.chance(0.55) ? { bulb: true, x: mid + rng.range(-off, off), y: o.y1 - rng.range(0.36, 0.5), z: -o.depth * 0.52, power: 0.09 } : { bulb: false, x: mid, y: o.y1 - 0.24, z: 0.07 - o.depth, power: 0.1 };
}

/** The lamp and the patch of light around it; nothing shines by itself here, but in a dark room what is white looks lit. */
function drawLamp(pen, o, lamp, paint) {
  const { x0, x1, y1 } = o;
  const zb = -o.depth;
  const { x, y, z } = lamp;
  const rim = (a, b) => (lamp.bulb ? [Math.max(x0, Math.min(x1, x + a)), y1 - 0.004, Math.max(zb, Math.min(0, z + b))] : [Math.max(x0, Math.min(x1, x + a * 1.5)), Math.max(y - 0.5, Math.min(y1, y + b * 0.6)), zb + 0.004]);
  const mid = rim(0, 0);
  for (let i = 0; i < 8; i++) {
    const [p, q] = [i, i + 1].map((k) => rim(Math.cos((k * Math.PI) / 4) * 0.8, Math.sin((k * Math.PI) / 4) * 0.8));
    pen.face('plaster', [...mid, ...(lamp.bulb ? [...p, ...q] : [...p, ...q])], paint, 1);
  }
  const { room } = pen;
  pen.room = null;
  if (lamp.bulb) {
    pen.wire([x, y1, z, x, y + 0.05, z], 0.004, 0x3a3834, 0.3);
    pen.round('plastic', x, z, [0, y - 0.045, 0.028, y - 0.02, 0.028, y + 0.01, 0.012, y + 0.05], 7, 0xfff3d2, 1);
  } else pen.box('plastic', x - 0.5, x + 0.5, y - 0.016, y + 0.016, z - 0.03, z, 0xf9fbf2, F | D | T, 1);
  pen.room = room;
}

/** An old cloth across the upper part of the opening, against the sun. */
function drawBlind(pen, x0, x1, y1, { h: long, c }, detail) {
  const n = detail === 0 ? 4 : 2;
  const [z, w] = [-0.115, (x1 - x0) / n];
  const low = Array.from({ length: n + 1 }, (_, i) => y1 - long * (0.93 + 0.09 * Math.sin(i * 2.1 + long * 20)));
  for (let i = 0; i < n; i++) {
    const [a, b] = [x0 + w * i, x0 + w * (i + 1)];
    pen.face('fabric', [a, low[i], z + 0.012 * (i % 2), b, low[i + 1], z + 0.012 * ((i + 1) % 2), b, y1, z, a, y1, z], i % 2 ? c : shade(c, 0.95), 1);
  }
}

/** What the seller sits or stands on: exactly the solid of shops.js. */
function drawSeat(pen, { x0, x1, z0, z1, h, kind }, y, rng) {
  const top = y + h;
  if (kind === 'board') {
    pen.box('wood', x0, x1, y, top, z0, z1, WHITE, F | L | R | T, 0.9);
    return;
  }
  const soft = Math.min(0.07, h * 0.25);
  const c = rng.pick([0x7a2c2c, 0xb9b09a, 0x3f5670, 0x8a6a3a, 0x4d6048]);
  if (kind === 'stool') pen.box('plastic', x0, x1, y, top - soft, z0, z1, rng.pick([0xa8402f, 0x2f5f94, 0x8f8a80]), F | L | R, 0.8);
  else if (kind === 'chest') pen.box('wood', x0, x1, y, top - soft, z0, z1, WHITE, F | L | R, 0.8);
  else {
    // A plank on two blocks.
    for (const [a, b] of [[x0, x0 + 0.12], [x1 - 0.12, x1]]) pen.box('brick', a, b, y, top - soft - 0.035, z0, z1, WHITE, F | L | R, 0.8);
    pen.box('wood', x0, x1, top - soft - 0.035, top - soft, z0, z1, WHITE, F | L | R | D, 0.9);
  }
  pen.box('fabric', x0, x1, top - soft, top, z0, z1, c, F | L | R | T, 0.95);
}

/** Room, counter, goods. All of it stands in the light that gets that far into a shop: see light.js. */
function interior(pen, o, inset, rng, detail, c) {
  const { x0, x1, y0, y1, shop } = o;
  const zb = -o.depth;
  const { show } = TRADES[shop.trade];
  const paint = rng.pick(INSIDE);
  const m = 'plaster';
  const half = shop.kind === 'half';
  const lamp = shop.lamp && detail < 3 ? lampOf(o, rng.fork('lamp')) : null;
  pen.room = new Room(pen.f, { depth: o.depth, y0, y1, cover: coverOf(shop), lamp });
  const cuts = (detail < 2 ? [0, 0.18, 0.5, 1] : [0, 0.3, 1]).map((t) => zb * t);
  for (let i = 1; i < cuts.length; i++) {
    pen.right(m, x0, cuts[i], cuts[i - 1], y0, y1, paint);
    pen.left(m, x1, cuts[i], cuts[i - 1], y0, y1, paint);
  }
  pen.front(m, x0, x1, y0, y1, zb, paint);
  pen.down(m, x0, x1, zb, cuts[1], y1, paint);
  pen.down(m, x0, x1, cuts[1], 0, y1, paint);
  pen.top('concrete', x0, x1, zb, inset, y0, WHITE);
  if (lamp) drawLamp(pen, o, lamp, paint);
  if (!half && pen.trim) rolledCurtain(pen, o, c, rng, detail);
  else if (!half) {
    // Rolled-up curtain under the lintel, with its guides.
    pen.box('metal_painted', x0, x1, y1 - 0.26, y1 - 0.01, -0.36, -0.13, 0x9aa1a5, F | D, 0.8);
    for (const [a, b] of [[x0, x0 + 0.045], [x1 - 0.045, x1]]) pen.box('metal_painted', a, b, y0, y1 - 0.2, -0.17, -0.13, 0x8f9699, F | L | R, 0.8);
  }
  const shelves = shelvesOf(o.depth);
  const open = Math.min(y1 - 0.45, half ? y0 + shop.drop + 0.5 : Infinity);
  // Little is seen of the shelves in the back.
  pen.room.full = 0.55;
  if (open > y0 + 1.3) drawBack(pen, show.back, x0 + 0.06, x1 - 0.06, y0 + 0.72, open, zb + 0.01, rng, Math.max(1, detail), shelves);
  pen.room.full = 0.95;
  pen.room.goods = GOODS;
  drawCounter(pen, show.counter, x0 + 0.05, x1 - 0.05, y0, -COUNTER, -0.1, rng, detail);
  if (shop.seat) drawSeat(pen, shop.seat, y0, rng.fork('seat'));
  if (!half && detail < 3) {
    if (shop.blind) drawBlind(pen, x0 + 0.02, x1 - 0.02, y1 - 0.02, shop.blind, detail);
    drawHanging(pen, show.hang, x0 + 0.08, x1 - 0.08, y1 - 0.02, -0.075, y0 + 1.05, y0 + 1.82, rng, detail);
    // More of it below the ceiling, and shelves along the sides.
    const more = rng.fork('more');
    drawHangingInside(pen, show.hang, x0 + 0.26, x1 - 0.26, y1 - 0.02, -COUNTER + 0.06, y0 + 1.3, y0 + 1.86, more, detail);
    const [from, long] = [-COUNTER - 0.04, o.depth - COUNTER - shelves - 0.08];
    if (long > 0.35 && x1 - x0 > 1.7) for (const side of [1, -1]) {
      const f = pen.f;
      pen.frame(side > 0 ? sideFrame(f, x0, from, 1) : sideFrame(f, x1, from - long, -1));
      drawAside(pen, show.back, long, y0 + 0.62, y1 - 0.5, 0.2, more, detail);
      pen.frame(f);
    }
  }
  pen.room = null;
}

/**
 * One shop opening with what belongs above it.
 * @param {object} o opening of type 'shop' with `shop`
 * @param {{wall: number, plaster: string, shutters: number[], inset: number, src: string, wear: number, address: string}} env
 *   `wear`: of the house, 0 to 1; `address`: what its boards say about where it stands, by its key in the sign atlas
 */
export function drawShop(pen, o, env, rng, detail, out, signs) {
  const { shop } = o;
  const c = env.shutters[Math.round(o.x0 * 7) % 3 === 0 ? 1 : 0];
  if (shop.kind === 'shut') {
    reveal(pen, env.plaster, o, o.depth, env.wall, 'lrt');
    pen.top('concrete', o.x0, o.x1, -o.depth, env.inset, o.y0, WHITE, 0.6, 0.85);
    curtain(pen, o.x0, o.x1, o.y0, o.y1, o.y0, -o.depth, c, detail, true, env.wear, rng.fork('shutter'));
  } else {
    interior(pen, o, env.inset, rng, detail, c);
    if (shop.kind === 'half') curtain(pen, o.x0, o.x1, o.y0 + shop.drop, o.y1, o.y0, -0.085, c, detail, false, env.wear, rng.fork('shutter'));
  }
  if (pen.trim) drawMouth(pen, o, env.wall, shop.kind === 'shut' ? o.depth : 0.095, detail);
  for (const b of shop.boards ?? []) {
    // In the opening, in the same shade as the goods beside it.
    const inside = (draw) => {
      pen.room = new Room(pen.f, { depth: o.depth, y0: o.y0, y1: o.y1, cover: coverOf(shop) });
      pen.room.goods = GOODS;
      draw();
      pen.room = null;
    };
    if (b.kind === 'counter') inside(() => drawCounterPlate(pen, b, o, detail, out, env, signs));
    else drawBoard(pen, b, detail, out, env, signs, inside);
  }
}

/** Grid of cloth with smooth shading. `at(u, v)` gives [x, y, z]; one tint per column. */
function cloth(pen, m, nu, nv, at, tint, ao) {
  const l = pen.layer(m);
  const e = 0.02;
  for (let i = 0; i < nu; i++) {
    l.room((nv + 1) * 2, nv * 6);
    const k = l.v;
    for (let j = 0; j <= nv; j++) for (const u of [i / nu, (i + 1) / nu]) {
      const v = j / nv;
      const [x, y, z] = at(u, v);
      const [a, b] = [at(Math.max(0, u - e), v), at(Math.min(1, u + e), v)];
      const [p, q] = [at(u, Math.max(0, v - e)), at(u, Math.min(1, v + e))];
      const [ux, uy, uz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const [vx, vy, vz] = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
      // v runs outwards, u to the right: v x u points up.
      const n = [vy * uz - vz * uy, vz * ux - vx * uz, vx * uy - vy * ux];
      const s = Math.hypot(...n) || 1;
      pen.vertex(l, x, y, z, n[0] / s, n[1] / s, n[2] / s, x, z, tint(i), typeof ao === 'number' ? ao : ao(u, v));
    }
    for (let j = 0; j < nv; j++) {
      const a = k + j * 2;
      pen.triangle(l, a, a + 2, a + 3);
      pen.triangle(l, a, a + 3, a + 1);
    }
  }
}

/** @param {import('./shops.js').Awning} a */
function awning(pen, a, inset, rng, detail) {
  const { x0, x1, y, fall, kind, sag, tilt, poles, foot } = a;
  const depth = inset + a.depth;
  const w = x1 - x0;
  /** Height of the front edge, not counting the sag. */
  const front = (u) => y - fall + tilt * (u - 0.5);
  const old = rng.range(0.08, 0.4);
  const c = kind === 'sheet' ? a.c : mix(a.c, SUN, old);
  const steel = 'metal_painted';
  const grey = rng.pick([0x5c6165, 0x6d7276, 0x4f6f8a]);
  if (kind === 'sheet') {
    pen.face('metal_sheet', [x0, front(0.5), depth, x1, front(0.5), depth, x1, y, 0, x0, y, 0], c, [1, 1, 0.9, 0.9]);
    pen.face('metal_sheet', [x0, y - 0.012, 0, x1, y - 0.012, 0, x1, front(0.5) - 0.012, depth, x0, front(0.5) - 0.012, depth], shade(c, 0.8), [0.25, 0.25, 0.5, 0.5]);
    if (detail < 2) pen.box(steel, x0, x1, front(0.5) - 0.055, front(0.5) - 0.015, depth - 0.07, depth - 0.03, grey, F | D | T, 0.8);
  } else {
    // A wide one is tied up in the middle as well and hangs in two bellies, one deeper than the other.
    const two = w > 2.5 && rng.chance(0.6);
    const nu = detail > 0 ? (two ? 4 : 3) : (two ? 6 : 4) + (pen.trim ? 2 : 0);
    const nv = detail === 0 ? 3 : 2;
    const [left, right] = two ? [rng.range(0.55, 1), rng.range(0.55, 1)] : [1, 1];
    const belly = (u) => {
      const t = two ? (u * 2) % 1 : u;
      return 4 * t * (1 - t) * (u < 0.5 ? left : right);
    };
    const hang = (u, v) => sag * (belly(u) * (0.25 + 0.75 * v) + 1.2 * v * (1 - v));
    const at = (u, v) => [x0 + w * u, y - fall * v + tilt * (u - 0.5) * v - hang(u, v), depth * v];
    cloth(pen, 'fabric', nu, nv, at, () => c, (u, v) => 0.8 + 0.2 * v);
    if (detail < 2 && rng.chance(kind === 'tarp' ? 0.55 : 0.35)) {
      // Mended with pieces of other sheets.
      for (let i = 0, n = rng.int(1, detail === 0 ? 3 : 1); i < n; i++) {
        const [u, v, du, dv] = [rng.range(0.05, 0.68), rng.range(0.08, 0.5), rng.range(0.12, 0.26), rng.range(0.2, 0.42)];
        const lift = (q) => [q[0], q[1] + 0.016, q[2] + 0.004];
        pen.face('fabric', [...lift(at(u, v + dv)), ...lift(at(u + du, v + dv * 0.94)), ...lift(at(u + du * 0.94, v)), ...lift(at(u + 0.02, v + 0.02))], mix(rng.pick([0xb09e79, 0x44719f, 0x8b8e90, 0xcbc6b6, 0x4a7560, 0x3a3b3d]), SUN, rng.range(0.1, 0.4)), 0.95);
      }
    }
    if (detail === 0 && kind === 'cloth' && pen.trim) scallops(pen, (u) => at(u, 1), depth + 0.004, Math.max(6, Math.round(w / 0.27)), c, HEM - 0.008);
    else if (detail < 3) for (let i = 0; i < nu; i++) {
      const [p, q] = [at(i / nu, 1), at((i + 1) / nu, 1)];
      const [d0, d1] = [i, i + 1].map((k) => 0.045 + 0.05 * Math.abs(Math.sin(k * 2.3 + a.depth * 9)));
      const z = depth + 0.004;
      pen.face('fabric', [p[0], p[1] - d0, z, q[0], q[1] - d1, z, q[0], q[1], depth, p[0], p[1], depth], shade(c, 0.9), 0.95);
    }
  }
  const sides = detail === 0 ? 5 : 3;
  for (const u of [0, 1]) {
    const x = u ? x1 - 0.05 : x0 + 0.05;
    if (poles) pen.rod(kind === 'tarp' ? 'wood' : steel, x, foot - 0.1, depth - 0.05, x, front(u) + 0.03, depth - 0.05, 0.024, sides, kind === 'tarp' ? 0xffe9c8 : grey, 0.85);
    // Ropes up to the wall, or a bracket below it.
    if (detail < 2 && kind === 'tarp' && !poles) pen.wire([x, front(u), depth, x, y + 0.42, 0.02], 0.006, 0xb7ab8c, 0.95);
    else if (detail < 3) pen.rod(steel, x, y - fall * 0.92 - 0.09, 0, x, front(u) - 0.015, depth - 0.05, 0.011, 3, grey, 0.8);
  }
  if (poles && kind !== 'tarp' && detail < 3) pen.rod(steel, x0 + 0.05, front(0) - 0.02, depth - 0.05, x1 - 0.05, front(1) - 0.02, depth - 0.05, 0.014, 3, grey, 0.85);
}

/** The top of the platform: darker below the awnings. */
function platformTop(pen, m, { x0, x1, z1, y1 }, inset, awnings) {
  let from = x0;
  for (const a of [...awnings].sort((p, q) => p.x0 - q.x0)) {
    const [p, q] = [Math.max(from, a.x0), Math.min(x1, a.x1)];
    if (q - p < 0.1) continue;
    pen.top(m, from, p, inset, z1, y1, WHITE, 0.85, 1);
    pen.room = new Porch(pen.f, { z: inset + a.depth, open: 1 });
    pen.top(m, p, q, inset, z1, y1, WHITE);
    pen.room = null;
    from = q;
  }
  pen.top(m, from, x1, inset, z1, y1, WHITE, 0.85, 1);
}

/**
 * Everything the shops of a front have put out on the street: platform, goods, awnings. In the frame of the main wall.
 * @param {import('./massing.js').Front} front
 */
export function drawForecourt(pen, front, inset, seed, detail, signs, stockPilot=false) {
  const { apron } = front;
  if (apron) {
    const { x0, x1, z1, y0, y1, m } = apron;
    pen.front(m, x0, x1, y0, y1, z1, WHITE, 0.45, 0.9);
    platformTop(pen, m, apron, inset, front.shops.flatMap((q) => q.awning ?? []));
    pen.left(m, x0, inset, z1, y0, y1, WHITE, 0.5, 0.9);
    pen.right(m, x1, inset, z1, y0, y1, WHITE, 0.5, 0.9);
  }
  front.shops.forEach((shop, i) => {
    const rng = new Rng(seed, 'forecourt', i);
    if (shop.awning) pen.room = new Porch(pen.f, { z: inset + shop.awning.depth, open: 1 });
    for (const q of shop.props ?? []) drawProp(pen, q, rng, detail, signs, stockPilot);
    pen.room = null;
    if (shop.awning) awning(pen, shop.awning, inset, rng, detail);
  });
}

/** Awnings, platform and goods as seen from far away. */
export function drawForecourtFar(pen, front, inset, detail) {
  const { apron } = front;
  if (apron && detail < 2) pen.box(apron.m, apron.x0, apron.x1, apron.y0, apron.y1, inset, apron.z1, WHITE, F | T, 0.85);
  front.shops.forEach((shop, i) => {
    const a = shop.awning;
    if (a) pen.room = new Porch(pen.f, { z: inset + a.depth, open: 1 });
    if (detail < 1) for (const q of shop.props ?? []) pen.box('plastic', q.x0, q.x1, q.y, q.y + q.h * 0.85, q.z0, q.z1, shade(TINT[q.kind] ?? 0xa9825a, 0.85), F | T, 0.8);
    pen.room = null;
    if (!a || detail > 3) return;
    const z = inset + a.depth;
    const m = a.kind === 'sheet' ? 'metal_sheet' : 'fabric';
    const c = a.kind === 'sheet' ? a.c : mix(a.c, SUN, 0.24);
    // The belly of the cloth on the average.
    const [l, r] = [a.y - a.fall - a.sag * 0.4 - a.tilt / 2, a.y - a.fall - a.sag * 0.4 + a.tilt / 2];
    pen.face(m, [a.x0, l, z, a.x1, r, z, a.x1, a.y, 0, a.x0, a.y, 0], c, [1, 1, 0.9, 0.9]);
    if (m === 'metal_sheet') pen.face(m, [a.x0, a.y - 0.02, 0, a.x1, a.y - 0.02, 0, a.x1, r - 0.02, z, a.x0, l - 0.02, z], shade(c, 0.8), 0.4);
    pen.face(m, [a.x0, l - 0.08, z, a.x1, r - 0.08, z, a.x1, r, z, a.x0, l, z], shade(c, 0.9), 0.95);
    if (a.poles && detail < 2) for (const [x, y] of [[a.x0 + 0.05, l], [a.x1 - 0.05, r]]) pen.front('metal_painted', x - 0.03, x + 0.03, a.foot - 0.1, y, z - 0.04, 0x6d7276, 0.85);
  });
}

/** What goods on a platform come to as one colour. */
const TINT = {
  sacks: 0xc9ad7a, crates: 0xb5503f, cooler: 0xc9cdcc, stove: 0x8f9192, piles: 0xc99a55, baskets: 0xc98a4a, stools: 0xb5503f, flowers: 0xe09a2a, rolls: 0x9a4a5a, umbrella: 0xc9502a,
  pots: 0xb58a4a, rack: 0xa9808a, fruit: 0xd98f35, vegetables: 0x8f8f45, tins: 0xc9c4b0, pipes: 0xb0b4b4, shoes: 0x6f4a35, board: 0x8f5a4a, chairs: 0xc9b8a8, tyres: 0x35332f, scale: 0xc0554a,
};
