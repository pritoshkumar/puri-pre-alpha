// How much of the ground each figure covers: outlines round everything it does without going anywhere, or while it walks.
//
// Measured on the finished meshes: everything that belongs to a figure, seen from above, in the movements `rest`, `nose`, `sniff`, `walk`, `trot`
// and their bends, or `rest`, `doze` and `chin` for one that lies or sits; round it a convex outline, whose corners were taken away one by one, always
// the one that costs the least ground, until eight were left. Whoever changes a figure or one of these movements measures again: the tests of the
// figures fail when a mesh leaves its outline.
//
// Metres, seen from above: [to the left, ahead], the animal looks ahead. At most eight corners, as `world.movers` wants them.

export const OUTLINES = Object.freeze({
  cow: { high: 1.24, ring: [[-0.34, 0.71], [-0.3, -0.79], [-0.01, -0.86], [0.31, -0.79], [0.33, 0.71], [0.24, 1.08], [0, 1.13], [-0.24, 1.08]] },
  cow_lying: { high: 0.86, ring: [[-0.2, -0.27], [-0.1, -0.65], [0.05, -0.69], [0.38, -0.56], [0.5, -0.37], [0.42, 1.05], [-0.06, 1.06], [-0.21, 0.66]] },
  bull: { high: 1.44, ring: [[-0.37, 0.78], [-0.33, -0.87], [0, -0.95], [0.33, -0.87], [0.36, 0.78], [0.27, 1.19], [-0.02, 1.24], [-0.27, 1.18]] },
  bull_lying: { high: 0.99, ring: [[-0.22, -0.29], [-0.11, -0.71], [0.02, -0.76], [0.4, -0.65], [0.51, -0.51], [0.47, 1.14], [-0.06, 1.18], [-0.22, 0.73]] },
  calf: { high: 0.79, ring: [[-0.22, 0.39], [-0.17, -0.51], [0, -0.54], [0.17, -0.51], [0.22, 0.4], [0.15, 0.64], [-0.01, 0.67], [-0.15, 0.64]] },
  calf_lying: { high: 0.46, ring: [[-0.11, -0.15], [-0.04, -0.41], [0.21, -0.38], [0.27, -0.32], [0.26, 0.59], [0.21, 0.63], [-0.04, 0.64], [-0.15, 0.39]] },
  dog: { high: 0.7, ring: [[-0.15, -0.39], [-0.05, -0.43], [0.05, -0.43], [0.16, -0.38], [0.15, 0.37], [0.13, 0.52], [0, 0.54], [-0.15, 0.52]] },
  dog_lying: { high: 0.39, ring: [[-0.18, -0.11], [-0.14, -0.28], [0.05, -0.35], [0.14, -0.32], [0.18, -0.1], [0.16, 0.49], [0.05, 0.53], [-0.08, 0.45]] },
  dog_curled: { high: 0.2, ring: [[-0.2, -0.16], [0.05, -0.33], [0.24, -0.14], [0.26, -0.04], [0.16, 0.21], [0.01, 0.24], [-0.16, 0.18], [-0.26, 0]] },
  dog_side: { high: 0.15, ring: [[-0.45, -0.27], [-0.38, -0.41], [-0.27, -0.48], [0.06, -0.24], [0.13, 0.11], [0.11, 0.21], [-0.33, 0.52], [-0.54, 0.45]] },
  dog_sitting: { high: 0.74, ring: [[-0.11, -0.2], [0.02, -0.31], [0.11, -0.34], [0.18, -0.28], [0.12, 0.13], [0.08, 0.32], [-0.08, 0.32], [-0.14, 0]] },
  puppy: { high: 0.36, ring: [[-0.09, 0.18], [-0.08, -0.18], [0.01, -0.22], [0.08, -0.18], [0.09, 0.17], [0.08, 0.26], [0, 0.28], [-0.07, 0.27]] },
});

/**
 * @typedef {object} Box a rectangle on the ground, in the frame of an animal
 * @property {number} x0 to the right (negative) @property {number} x1 to the left @property {number} z0 behind (negative) @property {number} z1 ahead
 */

/** The smallest rectangle round the outlines of some figures. @param {...string} names @returns {Box} */
export function boxOf(...names) {
  const points = names.flatMap((name) => OUTLINES[name].ring);
  const [xs, zs] = [points.map((p) => p[0]), points.map((p) => p[1])];
  return Object.freeze({ x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) });
}

/** What `world.movers.add()` needs for some figures: the outline of one, or a rectangle round several between which an animal is changing. */
export function shapeOf(...names) {
  const y1 = Math.max(...names.map((name) => OUTLINES[name].high));
  if (names.length === 1) return { ring: OUTLINES[names[0]].ring, y1 };
  const { x0, x1, z0, z1 } = boxOf(...names);
  return { ring: [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], y1 };
}

/** Distance from a point to the rectangle of an animal that stands at (x, z) with heading `yaw`; below 0 inside. */
export function gapTo(box, x, z, yaw, px, pz) {
  const [dx, dz] = [px - x, pz - z];
  const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
  const left = dx * c - dz * s;
  const ahead = dx * s + dz * c;
  const u = Math.max(box.x0 - left, left - box.x1);
  const v = Math.max(box.z0 - ahead, ahead - box.z1);
  return u <= 0 && v <= 0 ? Math.max(u, v) : Math.hypot(Math.max(0, u), Math.max(0, v));
}
