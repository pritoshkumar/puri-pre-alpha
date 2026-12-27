// Things made of tube, bar and sheet that several builders of this folder share. All stand at the origin with their base at
// y = 0 and face +z.

import { clipRingToRect } from '../shared/polygon.js';

export const PAINT = Object.freeze({ white: 0xeeece4, red: 0xb3372b, yellow: 0xdba628, black: 0x2c2c2e, grey: 0x8d9296, green: 0x37604a });

/** Colours of a barricade: ground of the plate, slanting stripes, frame, and what plate and stripes look like from afar. */
export const SCHEMES = Object.freeze({
  limit: Object.freeze({ plate: PAINT.white, stripe: PAINT.red, frame: PAINT.white, far: 0xd3b0aa }),
  traffic: Object.freeze({ plate: PAINT.yellow, stripe: PAINT.black, frame: PAINT.yellow, far: 0xa37c29 }),
});

export const BARRICADE = Object.freeze({ height: 1.25, plate: [0.76, 1.19], foot: 0.27, tube: 0.045 });

/** Square tube between two points in the plane z = 0 that run along x or y. */
function bar(mb, x0, y0, x1, y1, half, color, faces) {
  mb.box('metal_painted', x0, y0, -half, x1, y1, half, { color, faces });
}

/** A plate in the plane z, seen from +z, with stripes that lean to the right. */
function striped(mb, half, y0, y1, z, { plate, stripe }, width) {
  const lean = y1 - y0;
  const rect = { minX: -half, minZ: y0, maxX: half, maxZ: y1 };
  let dark = false;
  for (let x = -half - lean; x < half; x += width, dark = !dark) {
    const shape = clipRingToRect([[x, y0], [x + width, y0], [x + width + lean, y1], [x + lean, y1]], rect).filter((p, i, all) => {
      const q = all[(i + all.length - 1) % all.length];
      return Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-4;
    });
    if (shape.length >= 3) mb.face('metal_painted', shape.map(([px, py]) => [px, py, z]), { color: dark ? stripe : plate, uvOrigin: shape[0] });
  }
}

/**
 * A removable steel barricade of any length: frame on two cross feet, bars below, a striped plate above.
 * @param {import('../shared/mesh_builder.js').MeshBuilder} mb
 */
export function barricade(mb, length, lod, scheme) {
  const { height: h, plate: [p0, p1], foot, tube } = BARRICADE;
  const half = length / 2;
  const t = tube / 2;
  const { frame } = scheme;
  if (lod === 2) {
    bar(mb, -half, p0, half, h, t, scheme.far, 'zZy');
    bar(mb, -half, 0.2, half, 0.3, t, frame, 'zZy');
    for (const s of [-1, 1]) bar(mb, s * (half - t) - t, 0, s * (half - t) + t, p0, t, frame, 'zZ');
    return;
  }
  for (const s of [-1, 1]) {
    const x = s * (half - t);
    bar(mb, x - t, 0.03, x + t, h, t, frame, lod === 0 ? 'xXzZy' : 'xXzZ');
    mb.box('metal_painted', x - 0.025, 0, -foot, x + 0.025, 0.04, foot, { color: frame, faces: lod === 0 ? 'xXzZy' : 'xXy' });
  }
  const inner = half - tube;
  bar(mb, -inner, h - tube, inner, h, t, frame, 'zZyY');
  bar(mb, -inner, 0.2, inner, 0.2 + tube, t, frame, lod === 0 ? 'zZyY' : 'zZ');
  if (lod === 0) bar(mb, -inner, p0 - tube, inner, p0, t, frame, 'zZyY');
  striped(mb, inner, p0, p1, 0.006, scheme, lod === 0 ? 0.2 : 0.4);
  mb.within([-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, 0], () => striped(mb, inner, p0, p1, 0.006, scheme, lod === 0 ? 0.2 : 0.4));
  if (lod === 0) {
    const n = Math.max(2, Math.round((2 * inner) / 0.2));
    for (let i = 1; i < n; i++) {
      const x = -inner + (2 * inner * i) / n;
      bar(mb, x - 0.009, 0.2 + tube, x + 0.009, p0 - tube, 0.009, frame, 'xXzZ');
    }
  } else mb.box('metal_painted', -inner, 0.44, -0.012, inner, 0.5, 0.012, { color: frame, faces: 'zZ' });
}

/**
 * A board on two posts. The lettering fills the plate as far as its own proportions allow; without a face the plate stays blank.
 * @param {{width: number, height: number, bottom: number, color?: number, rim?: number}} o
 * @param {{uv: number[], width: number, height: number, style: {board: number}} | null | undefined} face from the sign atlas
 */
export function board(mb, { width, height, bottom, color = PAINT.white, rim = PAINT.red }, face, lod) {
  const [w, top] = [width / 2, bottom + height];
  const edge = 0.045;
  const back = 0.03;
  for (const s of [-1, 1]) {
    if (lod === 0) mb.cylinder('metal_painted', s * w * 0.72, 0, 0, top, 0.032, 0.032, 6, { color: PAINT.grey });
    else mb.box('metal_painted', s * w * 0.72 - 0.03, 0, -0.03, s * w * 0.72 + 0.03, top, 0.03, { color: PAINT.grey, faces: 'xXzZ' });
  }
  mb.box('metal_painted', -w - edge, bottom - edge, back, w + edge, top + edge, back + 0.03, { color: rim });
  const z = back + 0.034;
  const ground = face?.style.board ?? color;
  mb.quad('metal_painted', [-w, bottom, z], [w, bottom, z], [w, top, z], [-w, top, z], { color: ground });
  if (!face) return;
  const k = Math.min((width * 0.97) / face.width, (height * 0.94) / face.height);
  const [fw, fh, mid] = [(face.width * k) / 2, (face.height * k) / 2, bottom + height / 2];
  const [u0, v0, u1, v1] = face.uv;
  const f = z + 0.004;
  mb.quad('sign', [-fw, mid - fh, f], [fw, mid - fh, f], [fw, mid + fh, f], [-fw, mid + fh, f], { uv: [[u0, v1], [u1, v1], [u1, v0], [u0, v0]] });
}

/** Half of the outline of a board, for its collider. */
export const boardHalf = ({ width }) => [width / 2 + 0.045, 0.07];
