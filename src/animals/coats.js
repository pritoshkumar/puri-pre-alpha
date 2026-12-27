// Colours: how light and dark lie on a coat, and patches. Everything is a smooth function of the place on the standing animal.

import { hash32 } from '../shared/rng.js';

const lattice = new Map();
function table(seed) {
  let t = lattice.get(seed);
  if (!t) {
    t = Float32Array.from({ length: 4096 }, (_, i) => (hash32('animals/coat', seed, i) / 4294967296) * 2 - 1);
    lattice.set(seed, t);
  }
  return t;
}

/** Smooth noise in space, -1..1. @param {number} size metres from one blot to the next */
export function blot([x, y, z], size, seed = 0) {
  const t = table(seed);
  const [px, py, pz] = [x / size + 40, y / size + 40, z / size + 40];
  const [i, j, k] = [Math.floor(px), Math.floor(py), Math.floor(pz)];
  const s = (v) => v * v * (3 - 2 * v);
  const [u, v, w] = [s(px - i), s(py - j), s(pz - k)];
  const at = (a, b, c) => t[((a & 15) << 8) | ((b & 15) << 4) | (c & 15)];
  const mix = (a, b, f) => a + (b - a) * f;
  return mix(
    mix(mix(at(i, j, k), at(i + 1, j, k), u), mix(at(i, j + 1, k), at(i + 1, j + 1, k), u), v),
    mix(mix(at(i, j, k + 1), at(i + 1, j, k + 1), u), mix(at(i, j + 1, k + 1), at(i + 1, j + 1, k + 1), u), v),
    w,
  );
}

/** A soft spot: 1 in the middle, 0 from one radius on. */
export function spot(p, at, r) {
  const d = ((p[0] - at[0]) / r[0]) ** 2 + ((p[1] - at[1]) / r[1]) ** 2 + ((p[2] - at[2]) / r[2]) ** 2;
  return d >= 1 ? 0 : (1 - d) * (1 - d);
}

/** 0xRRGGBB scaled by a brightness. */
export function tone(colour, f) {
  const c = (s) => Math.max(0, Math.min(255, Math.round(((colour >> s) & 255) * f)));
  return (c(16) << 16) | (c(8) << 8) | c(0);
}
