// Directions in the world frame (docs/ARCHITECTURE.md section 3: x = east, z = SOUTH, y = up).
//
// yaw is that of shared/colliders.js boxRing and mesh_builder rotationY: at yaw 0 a vehicle faces +z, and its local +x
// axis is its LEFT side. Yaw grows when turning left.

export const TAU = Math.PI * 2;

export const forwardOf = (yaw) => [Math.sin(yaw), Math.cos(yaw)];
export const leftOf = (yaw) => [Math.cos(yaw), -Math.sin(yaw)];
export const yawOf = (dx, dz) => Math.atan2(dx, dz);

/** Angle in (-pi, pi]. */
export function wrap(angle) {
  const a = angle % TAU;
  return a > Math.PI ? a - TAU : a <= -Math.PI ? a + TAU : a;
}

export const mixAngle = (a, b, t) => a + wrap(b - a) * t;
export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/** World position of a point given in vehicle coordinates: `left` and `ahead` in metres from the centre. */
export function toWorld({ x, z, yaw }, left, ahead) {
  const [fx, fz] = forwardOf(yaw);
  const [lx, lz] = leftOf(yaw);
  return [x + lx * left + fx * ahead, z + lz * left + fz * ahead];
}

/** Inverse of toWorld: [left, ahead]. */
export function toLocal({ x, z, yaw }, px, pz) {
  const [fx, fz] = forwardOf(yaw);
  const [lx, lz] = leftOf(yaw);
  return [(px - x) * lx + (pz - z) * lz, (px - x) * fx + (pz - z) * fz];
}
