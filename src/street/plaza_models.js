// Models for the forecourt of the Lion Gate and the end of Grand Road before it: the ochre steel barricades that are wheeled about
// there, a pole with horn loudspeakers, a display that is switched off, and the tall masts with floodlights. MODELLED after what
// photographs show (docs/references/street.md); every measure is an estimate.

const METAL = 'metal_painted';
const DARK = 0x2e3033;
const STEEL = 0x8f9698;

/** Half the length of a section, half the depth of its frame and of its feet, and its height. */
export const SECTION = Object.freeze({ x: 1, z: 0.12, foot: 0.28, height: 1.16 });
/** Of paint in the sun, and of zinc. */
export const OCHRE = Object.freeze([0xc77a2b, 0xbd6c24, 0xcf8a3e, 0xb8682a, 0xc98540]);
export const ZINC = Object.freeze([0x9fa5a6, 0x8f9697]);
export const HORNS = Object.freeze({ r: 0.045, foot: 0.24, height: 5.2 });
export const DISPLAY = Object.freeze({ x: 1.62, z: 0.42, height: 3.35, bottom: 1.45 });
export const MAST = Object.freeze({ r: 0.19, height: 13.5 });

/** One section: a frame with upright bars on two cross feet, each with a castor at both ends. The tint is its paint. */
function section(mb, lod) {
  const { x, foot, height: h } = SECTION;
  const t = 0.021;
  const low = 0.2;
  const bar = (x0, y0, x1, y1, half = t, faces = 'xXzZ') => mb.box(METAL, x0, y0, -half, x1, y1, half, { faces });
  if (lod === 2) {
    bar(-x, h - 0.09, x, h, t, 'zZy');
    bar(-x, low, x, low + 0.05, t, 'zZ');
    for (const s of [-1, 0, 1]) bar(s * (x - 0.04) - 0.04, s ? 0 : low, s * (x - 0.04) + 0.04, h - 0.09, t, 'zZ');
    return;
  }
  const all = lod === 0 ? 'xXzZyY' : 'zZy';
  bar(-x, h - 2 * t, x, h, t, all);
  bar(-x, low, x, low + 2 * t, t, all);
  for (const s of [-1, 1]) bar(s * (x - t) - t, 0.12, s * (x - t) + t, h - 2 * t);
  if (lod === 0) bar(-x + 2 * t, h - 0.24, x - 2 * t, h - 0.21, 0.013, 'zZyY');
  const n = lod === 0 ? 13 : 6;
  const w = lod === 0 ? 0.01 : 0.017;
  for (let i = 1; i < n; i++) {
    const u = -x + t + ((2 * x - 2 * t) * i) / n;
    bar(u - w, low + 2 * t, u + w, h - (lod === 0 ? 0.24 : 2 * t), w, lod === 0 ? 'xXzZ' : 'zZ');
  }
  for (const s of [-1, 1]) {
    const u = s * (x - 0.17);
    mb.box(METAL, u - 0.022, 0.1, -foot, u + 0.022, 0.14, foot, { faces: lod === 0 ? 'xXzZy' : 'xXy' });
    if (lod === 0) bar(u - 0.015, 0.14, u + 0.015, low, 0.015);
    for (const k of [-1, 1]) {
      const z = k * (foot - 0.035);
      if (lod === 0) mb.box(METAL, u - 0.02, 0.06, z - 0.02, u + 0.02, 0.1, z + 0.02, { color: 0x6d6f70, faces: 'xXzZ' });
      mb.box(METAL, u - 0.016, 0, z - 0.045, u + 0.016, 0.082, z + 0.045, { color: DARK, faces: 'xXzZy' });
    }
  }
}

/** Horn loudspeakers on a pipe in a foot of concrete. @param {{n: number, seed: number}} o */
function horns(mb, lod, { n = 3, turns = [0, 1.9, -1.5] }) {
  const { r, foot, height: h } = HORNS;
  const k = lod === 0 ? 9 : 5;
  mb.cylinder('concrete', 0, 0, 0, 0.3, foot, foot * 0.9, lod === 0 ? 12 : 6, { color: 0xd6d2c8 });
  mb.cylinder(METAL, 0, 0, 0.3, h, r, r * 0.85, lod === 0 ? 8 : 4, { color: STEEL });
  for (let i = 0; i < n; i++) {
    const [y, a] = [h - 0.28 - i * 0.42, turns[i]];
    const [c, s] = [Math.cos(a), Math.sin(a)];
    // The axis of the lathe points outwards and a little down.
    mb.within([c, s * 0.12, s, s * 0.08, 0, 0.99, -0.12, y, -s, c * 0.12, c, c * 0.08], () => mb.within([1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0], () => {
      const bell = [[0.045, 0.12], [0.07, 0.3], [0.13, 0.42], [0.21, 0.5]];
      mb.lathe(METAL, bell, k, { color: 0xb9bdba, smooth: true });
      mb.lathe(METAL, [[0.2, 0.498], [0.06, 0.33], [0, 0.32]], k, { color: 0x6a6d6d, ao: 0.6 });
      mb.lathe(METAL, [[0, 0], [0.085, 0.01], [0.085, 0.12], [0.045, 0.13]], lod === 0 ? 8 : 5, { color: 0x7a7f80 });
    }));
  }
  if (lod === 0) mb.tube(METAL, [[r, h - 0.3, 0.02], [r + 0.012, h * 0.5, 0.03], [r + 0.01, 0.31, 0.02]], 0.008, 3, { color: DARK, caps: false });
}

/** A dark display in a frame on two legs with struts behind, switched off: nothing on it. */
function display(mb, lod) {
  const { x, z, height: h, bottom } = DISPLAY;
  const leg = { color: STEEL, faces: 'xXzZ' };
  for (const s of [-1, 1]) {
    const u = s * (x - 0.16);
    mb.box(METAL, u - 0.035, 0, 0.12, u + 0.035, h - 0.1, 0.19, leg);
    mb.box(METAL, u - 0.035, 0, -z, u + 0.035, 0.05, z, { color: STEEL, faces: 'xXzZy' });
    mb.tube(METAL, [[u, 0.05, -z + 0.05], [u, bottom + 1.1, 0.13]], 0.025, lod === 0 ? 5 : 3, { color: STEEL });
  }
  mb.box(METAL, -x, bottom, 0.18, x, h, 0.3, { color: 0x3a3c3f });
  const [i, f] = [0.07, 0.303];
  mb.quad(METAL, [-x + i, bottom + i, f], [x - i, bottom + i, f], [x - i, h - i, f], [-x + i, h - i, f], { color: 0x101113 });
  if (lod > 0) return;
  // Joints of the panels.
  for (let k = 1; k < 5; k++) mb.box(METAL, -x + i + ((2 * x - 2 * i) * k) / 5 - 0.003, bottom + i, f, -x + i + ((2 * x - 2 * i) * k) / 5 + 0.003, h - i, f + 0.002, { color: 0x1b1c1f, faces: 'xXz' });
  mb.box(METAL, -x + i, (bottom + h) / 2 - 0.003, f, x - i, (bottom + h) / 2 + 0.003, f + 0.002, { color: 0x1b1c1f, faces: 'yYz' });
  mb.tube(METAL, [[-x + 0.22, bottom + 0.5, 0.14], [x - 0.22, bottom + 0.5, 0.14]], 0.025, 5, { color: STEEL });
}

const LIGHTS = 8;
/** A tapering steel mast with a ring of floodlights at its top. */
function mast(mb, lod) {
  const { r, height: h } = MAST;
  const paint = { color: 0x9aa1a3 };
  const n = [10, 6, 4][lod];
  const ring = 0.82;
  mb.lathe(METAL, lod === 2 ? [[r * 0.9, 0], [0.08, h]] : [[r * 0.94, 0], [0.13, h * 0.5], [0.08, h], [0, h + 0.02]], n, paint);
  if (lod === 2) return void mb.lathe(METAL, [[ring + 0.1, h - 0.75], [ring + 0.16, h - 0.4], [ring - 0.1, h - 0.38]], 6, { color: 0x7d8486 });
  const y = h - 0.42;
  const around = (k, radius, up) => { const a = (k / LIGHTS) * 2 * Math.PI; return [Math.cos(a) * radius, up, -Math.sin(a) * radius]; };
  const hoop = Array.from({ length: LIGHTS + 1 }, (_, k) => around(k, ring, y));
  mb.tube(METAL, hoop, 0.03, lod === 0 ? 6 : 3, { ...paint, caps: false });
  for (let k = 0; k < LIGHTS; k += 2) mb.tube(METAL, [around(k, 0.07, y - 0.02), around(k, ring, y)], 0.022, lod === 0 ? 5 : 3, { ...paint, caps: false });
  for (let k = 0; k < LIGHTS; k++) {
    const a = ((k + 0.5) / LIGHTS) * 2 * Math.PI;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    // Outwards, its glass tilted towards the ground.
    mb.within([-s, 0.5 * c, 0.87 * c, c * (ring + 0.06), 0, 0.87, -0.5, y - 0.06, -c, -0.5 * s, -0.87 * s, -s * (ring + 0.06)], () => {
      mb.box(METAL, -0.2, -0.17, -0.05, 0.2, 0.17, 0.09, { color: 0x6f7678, faces: lod === 0 ? 'xXyYzZ' : 'xXyYZ' });
      mb.quad(METAL, [-0.17, -0.14, 0.092], [0.17, -0.14, 0.092], [0.17, 0.14, 0.092], [-0.17, 0.14, 0.092], { color: 0xe9ebe6 });
    });
  }
  if (lod > 0) return;
  mb.cylinder(METAL, 0, 0, h, h + 0.7, 0.012, 0.004, 4, { color: 0x6d7274 });
  mb.lathe(METAL, [[0.27, y - 0.14], [0.27, y + 0.1], [0.09, y + 0.16]], 10, { color: 0x858c8e });
  mb.box(METAL, -0.3, 0, -0.3, 0.3, 0.03, 0.3, { color: 0x7f8587, faces: 'xXyzZ' });
  for (let k = 0; k < 8; k++) { const [px, , pz] = around(k + 0.5, 0.25, 0); mb.cylinder(METAL, px, pz, 0.03, 0.085, 0.02, 0.02, 6, { color: 0x6d7274 }); }
  mb.box(METAL, -0.08, 0.5, r * 0.8, 0.08, 1.15, r * 0.95, { color: 0x858c8e, faces: 'xXyYz' });
  mb.lathe(METAL, [[0.176, 2.2], [0.19, 2.21], [0.19, 2.27], [0.174, 2.28]], 10, { color: 0x8b9194 });
}

export const PLAZA_MODELS = Object.freeze({ street_barricade_plaza: section, street_mast: mast });
/** Drawn by themselves into their tile. */
export const PLAZA_SINGLE = Object.freeze({ horns: { draw: horns }, display: { draw: (mb, lod) => display(mb, lod) } });
