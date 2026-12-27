// What is lying about: heaps of rubbish that somebody has swept together, slabs of a drain that have broken, a barricade tied from
// bamboo. Each is drawn by itself into its tile. All MODELLED. Heaps and slabs are low enough to walk over.

import { Rng } from '../shared/rng.js';
import { THING, frustum } from './goods.js';

const CLOTH = 'fabric'; // seen from both sides, as scraps are
const WOOD = 'wood';

/** Mostly paper, plates of leaves and thin bags; something bright now and then. */
const SCRAPS = [0xcfcabd, 0xb9b3a4, 0xd9d5ca, 0x8f8468, 0x74653f, 0x8a8a84, 0xa9a08a, 0x6f7f52, 0xc9c4b4, 0x9a4a3c, 0x4f77a0, 0xd0a23c, 0x3f7a55];
const BAGS = [0xd8d6cf, 0x2f3236, 0xb7bcc0, 0x7f9db8, 0xd0cdc4];
const SHELLS = [0x7a6a48, 0x8a7a52, 0x6b6f3f];

/** A heap 2w long and 2d deep, at most 0.19 m high. @param {{w: number, d: number, seed: number}} o */
function heap(mb, lod, { w, d, seed }) {
  const rng = new Rng('rubbish', seed);
  const n = lod === 0 ? 11 : 6;
  const h = rng.range(0.1, 0.15);
  const rim = Array.from({ length: n }, (_, i) => {
    const [a, r] = [(i / n) * 2 * Math.PI, rng.range(0.74, 1)];
    return [Math.cos(a) * w * r, 0.002, -Math.sin(a) * d * r];
  });
  const crest = rim.map(([x, , z]) => [x * 0.5 + rng.range(-0.05, 0.05), h * rng.range(0.7, 1), z * 0.5]);
  const top = [rng.range(-0.1, 0.1), h, 0];
  const soil = { color: rng.pick([0x5d5546, 0x6a6252, 0x574e43]) };
  for (let i = 0; i < n; i++) {
    const k = (i + 1) % n;
    mb.quad(THING, rim[i], rim[k], crest[k], crest[i], { ...soil, ao: 0.9 });
    mb.tri(THING, crest[i], crest[k], top, soil);
  }
  const high = (x, z) => h * Math.max(0, 1 - Math.max(0, Math.hypot(x / w, z / d) - 0.45) / 0.5);
  const scraps = lod === 0 ? 30 + Math.round(w * 14) : 7;
  for (let i = 0; i < scraps; i++) {
    const [a, r] = [rng.range(0, 6.283), Math.sqrt(rng.float()) * 0.98];
    const [x, z] = [Math.cos(a) * w * r, Math.sin(a) * d * r];
    const size = lod === 0 ? rng.range(0.03, 0.085) : rng.range(0.08, 0.16);
    const [turn, lift, lean] = [rng.range(0, 6.283), rng.range(0.004, 0.03), rng.range(0, 0.6)];
    const [c, s] = [Math.cos(turn) * size, Math.sin(turn) * size];
    const y = high(x, z) + lift;
    const k = rng.range(0.6, 1.3);
    mb.quad(CLOTH, [x - c - s * k, y, z + s - c * k], [x + c - s * k, y, z - s - c * k], [x + c + s * k, y + size * lean, z - s + c * k], [x - c + s * k, y + size * lean, z + s + c * k], { color: rng.pick(SCRAPS) });
  }
  if (lod > 0) return;
  for (let i = 0; i < 6; i++) {
    const [a, r] = [rng.range(0, 6.283), rng.range(0.1, 0.75)];
    const [x, z, size] = [Math.cos(a) * w * r, Math.sin(a) * d * r, rng.range(0.05, 0.09)];
    const [ax, az] = [size * rng.range(0.9, 1.4), size];
    frustum(mb, THING, x, high(x, z) - 0.02, z, [ax, az], [ax * 0.5, az * 0.45], size * 1.1, { color: rng.pick(i % 2 ? BAGS : SHELLS) });
  }
}

/** Slabs of concrete over a drain, side by side along x: some have sunk at one end, one or two are broken or gone. @param {{n: number, seed: number}} o */
function slabs(mb, lod, { n, seed }) {
  const rng = new Rng('slabs', seed);
  const [w, d, t] = [0.235, 0.3, 0.06];
  const x0 = -n * w;
  mb.quad(THING, [x0, 0.003, d - 0.05], [-x0, 0.003, d - 0.05], [-x0, 0.003, -d + 0.05], [x0, 0.003, -d + 0.05], { color: 0x2b2823, ao: 0.5 });
  const gone = rng.int(0, n - 1);
  for (let i = 0; i < n; i++) {
    const [broken, turn, tip, roll, y] = [rng.chance(0.3), rng.range(-0.06, 0.06), rng.range(-0.09, 0.09), rng.range(-0.05, 0.05), rng.range(0, 0.02)];
    if (i === gone) continue;
    const color = rng.pick([0xffffff, 0xe6e2d8, 0xd2cdc2]);
    const x = x0 + (2 * i + 1) * w;
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    // Turned a little, one end sunk, and out of true.
    mb.within([c, roll, s, x, 0, 1, tip, y + 0.02, -s, 0, c, rng.range(-0.02, 0.02)], () => {
      if (!broken || lod > 0) return void mb.box('concrete', -w + 0.008, 0, -d, w - 0.008, t, d, { color, faces: 'xXyzZ' });
      const cut = rng.range(-0.1, 0.12);
      mb.box('concrete', -w + 0.008, 0, -d, w - 0.008, t, cut - 0.02, { color, faces: 'xXyzZ' });
      mb.within([1, 0, 0, 0, 0, 1, -0.16, -0.012, 0, 0, 1, 0.01], () => mb.box('concrete', -w + 0.02, 0, cut + 0.02, w - 0.03, t, d - 0.02, { color, faces: 'xXyzZ' }));
    });
  }
}

/** Half the length and depth of the barricade, its height, and half the depth of one that has fallen over. */
export const BARRIER = Object.freeze({ x: 1.3, z: 0.3, height: 1.1, lying: 0.62 });
/** Two crossed pairs of poles with three rails. @param {{down: boolean, seed: number}} o */
function bamboo(mb, lod, { down, seed }) {
  const rng = new Rng('barrier', seed);
  const { x, z, height: h } = BARRIER;
  const n = lod === 0 ? 5 : 3;
  const pole = (a, b, r = 0.024) => mb.tube(WOOD, [a, b], [r, r * 0.86], n, { color: rng.pick([0xffffff, 0xe8dcc0, 0xd8cdb0]), caps: lod === 0 });
  const slack = () => rng.range(-0.04, 0.04);
  if (down) {
    // Fallen flat, or taken apart and laid down: one pair of legs with the rails on it.
    const at = (a, up, over) => [a, over, up - h / 2];
    for (const s of [-1, 1]) pole(at(s * (x - 0.1) + slack(), 0, 0.026), at(s * (x - 0.1), h, 0.026));
    for (const up of [0.24, 0.6, h - 0.1]) pole(at(-x + slack(), up + slack(), 0.068), at(x + slack(), up + slack(), 0.068), 0.021);
    return void pole(at(-x + 0.3, 0.1, 0.105), at(x - 0.3, h - 0.08, 0.105), 0.018);
  }
  for (const s of [-1, 1]) for (const t of [-1, 1]) pole([s * (x - 0.08) + slack() * t, 0, t * (z - 0.03)], [s * (x - 0.08), h, -t * 0.05]);
  for (const y of [0.34, 0.68, h - 0.08]) pole([-x + slack(), y + slack(), 0.03], [x + slack(), y + slack(), 0.03], 0.021);
  pole([-x + 0.35, 0.2, 0.05], [x - 0.35, h - 0.12, 0.05], 0.018);
}

export const RUBBISH_MODELS = Object.freeze({ rubbish: { draw: heap }, slabs: { draw: slabs }, bamboo: { draw: bamboo } });
