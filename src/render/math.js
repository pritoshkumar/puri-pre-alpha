// 4x4 matrices for WebGL (column-major) and view-frustum culling. Pure, no DOM, no GL.
//
// Rendering is camera-relative: every position handed to a matrix is already "world minus eye", computed in double
// precision on the CPU. Matrices therefore never contain a translation of kilometres, and nothing swims or jitters a
// few millimetres in front of the camera.
//
// Camera angles follow src/core/walker.js: yaw 0 looks north (-z), positive yaw turns left, positive pitch looks up,
// positive roll tilts the head to the right.

/** a * b */
export function multiply(a, b, out = new Float64Array(16)) {
  for (let c = 0; c < 4; c++) {
    const b0 = b[c * 4];
    const b1 = b[c * 4 + 1];
    const b2 = b[c * 4 + 2];
    const b3 = b[c * 4 + 3];
    for (let r = 0; r < 4; r++) out[c * 4 + r] = a[r] * b0 + a[4 + r] * b1 + a[8 + r] * b2 + a[12 + r] * b3;
  }
  return out;
}

/** Rotation from world axes to camera axes (camera looks along its -z). */
export function viewRotation(yaw, pitch, roll = 0, out = new Float64Array(16)) {
  const sy = Math.sin(yaw);
  const cy = Math.cos(yaw);
  const sp = Math.sin(pitch);
  const cp = Math.cos(pitch);
  const sr = Math.sin(roll);
  const cr = Math.cos(roll);
  // Unrolled camera axes in world coordinates.
  const rx = cy;
  const rz = -sy;
  const ux = sy * sp;
  const uy = cp;
  const uz = cy * sp;
  const bx = sy * cp; // backwards
  const by = -sp;
  const bz = cy * cp;
  out[0] = cr * rx - sr * ux;
  out[4] = -sr * uy;
  out[8] = cr * rz - sr * uz;
  out[1] = sr * rx + cr * ux;
  out[5] = cr * uy;
  out[9] = sr * rz + cr * uz;
  out[2] = bx;
  out[6] = by;
  out[10] = bz;
  out[3] = out[7] = out[11] = out[12] = out[13] = out[14] = 0;
  out[15] = 1;
  return out;
}

/** Unit vector the camera looks along. */
export function lookDirection(yaw, pitch) {
  const cp = Math.cos(pitch);
  return [-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp];
}

/**
 * Perspective projection.
 * @param {number} fovY radians
 * @param {{near?: number, far?: number, reversed?: boolean}} [options]
 *   reversed: depth 1 at `near` falling to 0 at infinity, for a clip space of 0..1 (EXT_clip_control). Otherwise the
 *   usual -1..1 between near and far.
 */
export function perspective(fovY, aspect, { near = 0.1, far = 8000, reversed = false } = {}, out = new Float64Array(16)) {
  const f = 1 / Math.tan(fovY / 2);
  out.fill(0);
  out[0] = f / aspect;
  out[5] = f;
  out[11] = -1;
  if (reversed) out[14] = near;
  else {
    out[10] = -(far + near) / (far - near);
    out[14] = (-2 * far * near) / (far - near);
  }
  return out;
}

/** Orthographic projection of the box to -1..1 on all axes. zNear and zFar are distances along the viewing direction. */
export function orthographic(left, right, bottom, top, zNear, zFar, out = new Float64Array(16)) {
  out.fill(0);
  out[0] = 2 / (right - left);
  out[5] = 2 / (top - bottom);
  out[10] = -2 / (zFar - zNear);
  out[12] = -(right + left) / (right - left);
  out[13] = -(top + bottom) / (top - bottom);
  out[14] = -(zFar + zNear) / (zFar - zNear);
  out[15] = 1;
  return out;
}

/** m * (x, y, z, w) */
export function transform(m, x, y, z, w = 1) {
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12] * w,
    m[1] * x + m[5] * y + m[9] * z + m[13] * w,
    m[2] * x + m[6] * y + m[10] * z + m[14] * w,
    m[3] * x + m[7] * y + m[11] * z + m[15] * w,
  ];
}

/** General inverse. Throws on a singular matrix, because drawing with garbage would hide the mistake. */
export function invert(m, out = new Float64Array(16)) {
  const a = Array.from({ length: 4 }, (_, r) => [m[r], m[4 + r], m[8 + r], m[12 + r], r === 0 ? 1 : 0, r === 1 ? 1 : 0, r === 2 ? 1 : 0, r === 3 ? 1 : 0]);
  for (let c = 0; c < 4; c++) {
    let pivot = c;
    for (let r = c + 1; r < 4; r++) if (Math.abs(a[r][c]) > Math.abs(a[pivot][c])) pivot = r;
    if (a[pivot][c] === 0) throw new Error('invert: singular matrix');
    [a[c], a[pivot]] = [a[pivot], a[c]];
    const k = 1 / a[c][c];
    for (let j = 0; j < 8; j++) a[c][j] *= k;
    for (let r = 0; r < 4; r++) {
      if (r === c || a[r][c] === 0) continue;
      const f = a[r][c];
      for (let j = 0; j < 8; j++) a[r][j] -= f * a[c][j];
    }
  }
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) out[c * 4 + r] = a[r][4 + c];
  return out;
}

/**
 * Planes [a, b, c, d] with a*x + b*y + c*z + d >= 0 inside, normalised, flattened: left, right, bottom, top, and the
 * near plane. There is deliberately no far plane: with reversed depth there is none, and streaming limits the distance.
 */
export function frustumPlanes(viewProjection, reversed = false, out = new Float64Array(20)) {
  const m = viewProjection;
  const row = (r) => [m[r], m[4 + r], m[8 + r], m[12 + r]];
  const w = row(3);
  const near = reversed ? w.map((v, i) => v - row(2)[i]) : w.map((v, i) => v + row(2)[i]);
  const planes = [w.map((v, i) => v + row(0)[i]), w.map((v, i) => v - row(0)[i]), w.map((v, i) => v + row(1)[i]), w.map((v, i) => v - row(1)[i]), near];
  planes.forEach((p, i) => {
    const l = Math.hypot(p[0], p[1], p[2]) || 1;
    for (let k = 0; k < 4; k++) out[i * 4 + k] = p[k] / l;
  });
  return out;
}

/** May the box be visible? Never false for a visible box; a box near a corner of the frustum may be kept needlessly. */
export function boxVisible(planes, minX, minY, minZ, maxX, maxY, maxZ) {
  for (let i = 0; i < planes.length; i += 4) {
    const a = planes[i];
    const b = planes[i + 1];
    const c = planes[i + 2];
    if (a * (a > 0 ? maxX : minX) + b * (b > 0 ? maxY : minY) + c * (c > 0 ? maxZ : minZ) + planes[i + 3] < 0) return false;
  }
  return true;
}

export function sphereVisible(planes, x, y, z, radius) {
  for (let i = 0; i < planes.length; i += 4) {
    if (planes[i] * x + planes[i + 1] * y + planes[i + 2] * z + planes[i + 3] < -radius) return false;
  }
  return true;
}
