// Covered drains: slabs laid one by one over a channel, no two quite alike: some have tipped, some are broken, a few are gone or
// are gratings, and weeds grow between them; and the round covers of chambers in the road. MODELLED; the widths follow common
// practice, see docs/references/ground.md.

import { hash, wearTone } from './partition.js';
import { grey } from './pavings.js';
import { carve } from './regions.js';
import { extent, slices, uvAcross, uvAlong } from './streets.js';
import { sprigs } from './weeds.js';

export const DRAIN = 0.46; // m: width of the covered channel
const TEXTURE = 4; // m: one repeat of concrete_road, keeps texture coordinates positive
const TIPPED = 0.015; // m: how much higher the one end of a slab lies than the ground beside it, at most
const FATE = { gone: 0.018, grating: 0.04, broken: 0.13, chipped: 0.19, tipped: 0.3 }; // shares of the slabs, added up
// Old cast iron: brown, rough and full of dust. The metal materials are smooth and flash in the low sun, so it is concrete dyed dark.
const IRON = Object.freeze({ r: 0.6, g: 0.52, b: 0.46 });

const ROUND = Array.from({ length: 11 }, (_, i) => [Math.cos((i / 11) * Math.PI * 2), Math.sin((i / 11) * Math.PI * 2)]);

const has = (region) => region.length > 0;

/** Which sides of a lane have a covered drain at the edge: bit 1 left, bit 2 right. MODELLED. */
export function drainsOf(street) {
  if (street.half < 1.4 || street.half > 4) return 0;
  const k = street.trait(21);
  return k < 0.22 ? 0 : k < 0.48 ? 1 : k < 0.74 ? 2 : 3;
}

/**
 * @param {import('./dressing.js').Env} env
 * @param {number[][]} region the ground over the channel
 * @param {{s: number[], t: number[]}} leg frame with s along the channel
 * @param {number} t0 where the channel begins across, for the bars of gratings
 * @param {number} seed integer that belongs to the whole drain; slabs are counted along s
 */
export function cover(env, region, leg, t0, seed) {
  const { sheets, lift, lod } = env;
  const own = (salt) => hash(seed, 0, salt);
  const tone = 0.74 + 0.18 * own(23);
  if (lod > 0) {
    sheets.region('concrete_road', region, lift, uvAlong(leg, 0.5), grey(tone * 0.9, 0.05));
    return;
  }
  const pitch = 0.9 + 0.35 * own(25);
  const [lo, hi] = extent(region, leg.s);
  const first = Math.floor(lo / pitch);
  const count = Math.ceil(hi / pitch) - first;
  const pick = (k, salt) => hash(seed, k, salt);
  const start = (k) => (k + (pick(k, 30) - 0.5) * 0.14) * pitch;
  const cuts = Array.from({ length: count }, (_, k) => start(first + k + 1));
  const place = (s, t) => [leg.s[0] * (s - leg.s[2]) + leg.t[0] * (t - leg.t[2]), leg.s[1] * (s - leg.s[2]) + leg.t[1] * (t - leg.t[2])];
  sprigs(env, region, cuts.flatMap((s, i) => (pick(first + i, 39) < 0.2 ? [place(s, t0 + DRAIN * (0.08 + 0.84 * pick(first + i, 40)))] : [])));
  slices(region, leg.s, cuts).forEach((part, i) => {
    if (!has(part)) return;
    const k = first + i;
    const kind = pick(k, 32);
    if (kind < FATE.gone) {
      // The cover is missing. MODELLED as a dark opening; the collision world has solid ground here.
      sheets.region('interior_dark', part, lift, uvAlong(leg), grey(0.7));
    } else if (kind < FATE.grating) {
      const bars = [];
      for (let b = 0; b < 8; b++) bars.push(t0 + 0.05 + b * 0.05, t0 + 0.075 + b * 0.05);
      slices(part, leg.t, bars).forEach((bar, j) => {
        if (has(bar)) sheets.region(j % 2 ? 'interior_dark' : 'concrete_road', bar, lift, uvAlong(leg), j % 2 ? grey(0.6) : IRON);
      });
    } else {
      const c = Math.min(1, tone * (0.84 + 0.28 * pick(k, 33)));
      // The texture has a joint at u = 0: that is the gap between this slab and the one before it.
      const uv = uvAlong(leg, TEXTURE - start(k), TEXTURE * pick(k, 35));
      const look = (shade, salt) => ({ ...grey(c * shade, 0.03 + 0.06 * pick(k, 36)), field: wearTone, tiltX: (pick(k, salt) - 0.5) * 0.05, tiltZ: (pick(k, salt + 1) - 0.5) * 0.05 });
      const [s0, s1] = [start(k), start(k + 1)];
      /** The one end lies up to `high` above the ground, the other one level with it. */
      const tipped = (high, way) => {
        const slope = (way * high) / (s1 - s0);
        return [leg.s[0] * slope, leg.s[1] * slope, (leg.s[2] - (way > 0 ? s0 : s1)) * slope];
      };
      if (kind < FATE.chipped) {
        // Broken across, or a corner gone: a line through it with soil in the gap.
        const corner = kind >= FATE.broken;
        const a = corner ? (pick(k, 41) < 0.5 ? 1 : -1) * (0.7 + 0.3 * pick(k, 42)) : 0.9 * (pick(k, 41) - 0.5);
        const [p, q] = [Math.cos(a), Math.sin(a)];
        const form = [0, 1].map((i) => p * leg.s[i] + q * leg.t[i]);
        const [x, z] = place(corner ? s1 - 0.2 - 0.12 * pick(k, 43) : s0 + (s1 - s0) * (0.32 + 0.36 * pick(k, 43)), t0 + DRAIN * (corner ? (a > 0 ? 0.8 : 0.2) : 0.5));
        form.push(-(form[0] * x + form[1] * z));
        const gap = 0.014 + 0.03 * pick(k, 44);
        const [near, crack, far] = slices(part, form, [0, gap]);
        const way = pick(k, 45) < 0.5 ? 1 : -1;
        if (has(near)) sheets.region('concrete_road', near, lift, uv, { ...look(1, 37), rise: tipped(TIPPED * pick(k, 46), way) });
        if (has(crack)) sheets.region('earth', crack, lift, uvAlong(leg), grey(0.5, 0.04));
        if (!has(far)) return;
        if (corner) sheets.region(pick(k, 47) < 0.5 ? 'interior_dark' : 'earth', far, lift, uvAlong(leg), grey(0.66, 0.04));
        else sheets.region('concrete_road', far, lift, uv, { ...look(0.93 + 0.07 * pick(k, 48), 49), rise: tipped(TIPPED * pick(k, 51), -way) });
      } else sheets.region('concrete_road', part, lift, uv, { ...look(1, 37), rise: kind < FATE.tipped ? tipped(TIPPED * (0.4 + 0.6 * pick(k, 46)), pick(k, 45) < 0.5 ? 1 : -1) : null });
    }
  });
}

/** Round cover in a square concrete frame, centred on (s, t). */
export function manhole(road, leg, square, s, t, k) {
  if (!has(square)) return;
  const { sheets, lift } = road;
  const x = leg.ox + leg.ux * (s - road.street.start - leg.s0) - leg.uz * t;
  const z = leg.oz + leg.uz * (s - road.street.start - leg.s0) + leg.ux * t;
  const ring = (r) => ROUND.map(([c, w]) => [x + c * r, z + w * r]);
  const frame = [];
  const cover = carve(square, ring(0.3), frame);
  for (const part of frame) sheets.region('concrete_road', part, lift, uvAlong(leg, 1.5 - s + TEXTURE), grey(0.74, 0.05));
  if (!has(cover)) return;
  const iron = k < 0.45;
  const rim = [];
  const lid = carve(cover, ring(0.265), rim);
  for (const part of rim) sheets.region('concrete_road', part, lift, uvAlong(leg), { r: IRON.r * 0.8, g: IRON.g * 0.8, b: IRON.b * 0.8 });
  if (!has(lid)) return;
  sheets.region('concrete_road', lid, lift, uvAcross(leg, 1.7 - t, 0.3), { ...(iron ? IRON : grey(0.62, 0.04)), tiltX: (k - 0.3) * 0.03 });
}
