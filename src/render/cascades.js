// Shadow map cascades for the sun: which part of the view each one covers, and its light matrix. Pure maths.
//
// Each cascade is the bounding sphere of a slice of the view frustum. A sphere has the same size whatever way the camera
// turns, and its centre moves in whole texels, so shadow edges stand still while one walks or looks around.

import { multiply, orthographic, transform } from './math.js';

/**
 * Smallest sphere around the slice [near, far] of a symmetric perspective frustum, centred on the view axis.
 * @returns {{centre: number, radius: number}} centre: distance along the view axis
 */
export function sliceSphere(near, far, fovY, aspect) {
  const t = Math.tan(fovY / 2);
  const k = t * t * (1 + aspect * aspect);
  // Where the near and far corners are equally far away; beyond `far` the far rim alone decides.
  const centre = Math.min(far, ((far + near) * (1 + k)) / 2);
  return { centre, radius: Math.hypot(far - centre, far * Math.sqrt(k)) };
}

/** World axes -> light axes (light shines along -z). */
export function lightRotation(sunDir) {
  const [x, y, z] = sunDir;
  const flat = Math.hypot(x, z);
  // `side` stays horizontal, so shadow texels are aligned with the horizon.
  const side = flat > 1e-6 ? [z / flat, 0, -x / flat] : [1, 0, 0];
  const up = [y * side[2] - z * side[1], z * side[0] - x * side[2], x * side[1] - y * side[0]];
  return Float64Array.from([side[0], up[0], x, 0, side[1], up[1], y, 0, side[2], up[2], z, 0, 0, 0, 0, 1]);
}

/**
 * @typedef {object} Cascade
 * @property {number} far            view distance up to which it is used
 * @property {number} radius
 * @property {number} texel          size of one shadow texel in metres
 * @property {Float64Array} matrix   eye-relative position -> clip space of the shadow map (-1..1)
 * @property {[number, number, number]} centre  eye-relative centre of the covered sphere
 */

/**
 * @param {object} view
 * @param {[number, number, number]} view.eye       world position of the camera
 * @param {[number, number, number]} view.look      unit view direction
 * @param {number} view.fovY
 * @param {number} view.aspect
 * @param {[number, number, number]} sunDir         unit vector towards the sun
 * @param {{ends: number[], size: number, reach?: number}} settings ends: far distance of each cascade; size: texels per
 *   side; reach: how far towards the sun casters are looked for, in metres
 * @returns {Cascade[]}
 */
export function fitCascades({ eye, look, fovY, aspect }, sunDir, { ends, size, reach = 220 }) {
  const rotation = lightRotation(sunDir);
  // Texels are fixed to the world. The world position of the eye in light axes is needed in full precision for that.
  const [ex, ey] = transform(rotation, ...eye, 0);
  let near = 0;
  return ends.map((far) => {
    const { centre, radius: exact } = sliceSphere(near, far, fovY, aspect);
    near = far * 0.9; // slices overlap a little, so that one can fade into the next
    // One texel of margin on each side for the snapping, two more for the filter.
    const radius = Math.ceil(exact * 16) / 16;
    const half = radius * (size / (size - 6));
    const texel = (2 * half) / size;
    const c = look.map((v) => v * centre);
    const [lx, ly, lz] = transform(rotation, ...c, 0);
    const sx = Math.round((ex + lx) / texel) * texel - ex;
    const sy = Math.round((ey + ly) / texel) * texel - ey;
    const box = orthographic(sx - half, sx + half, sy - half, sy + half, -lz - radius - reach, -lz + radius);
    return { far, radius, texel, matrix: multiply(box, rotation), centre: c };
  });
}

/** Six planes of a cascade's box, eye-relative, in the layout of math.js frustumPlanes(), for culling casters. */
export function cascadePlanes(matrix, out = new Float64Array(24)) {
  const row = (r) => [matrix[r], matrix[4 + r], matrix[8 + r], matrix[12 + r]];
  const w = row(3);
  let i = 0;
  for (let r = 0; r < 3; r++) {
    for (const sign of [1, -1]) {
      const p = row(r).map((v, k) => w[k] + sign * v);
      const l = Math.hypot(p[0], p[1], p[2]);
      for (let k = 0; k < 4; k++) out[i++] = p[k] / l;
    }
  }
  return out;
}
