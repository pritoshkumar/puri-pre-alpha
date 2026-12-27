// Small vector, quaternion and matrix kit for the characters. No dependencies, no allocation in the hot functions.
//
// Quaternions are stored x, y, z, w. Affine matrices are row-major 3x4, exactly as in src/shared/mesh_builder.js, and
// live in flat arrays at an offset, so that a whole skeleton or a whole clip is one typed array.

export const DEG = Math.PI / 180;

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const wrap01 = (t) => t - Math.floor(t);
/** Length of (x, z), for everything that is asked for many people in every step: Math.hypot takes some twenty times as long. */
export const span = (x, z) => Math.sqrt(x * x + z * z);

export function smoothstep(lo, hi, v) {
  const t = clamp((v - lo) / (hi - lo), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Smallest signed difference a - b of two angles, in (-pi, pi]. */
export function angleDelta(a, b) {
  let d = (a - b) % (2 * Math.PI);
  if (d > Math.PI) d -= 2 * Math.PI;
  else if (d <= -Math.PI) d += 2 * Math.PI;
  return d;
}

/**
 * Smooth curve through scattered knots of a periodic function (period 1): cubic Hermite with monotone (Fritsch-Carlson)
 * slopes, so the curve has its extremes exactly at the knots and never overshoots them.
 * @param {Array<[number, number]>} knots [phase in 0..1, value], sorted by phase
 * @returns {(phase: number) => number}
 */
export function periodicCurve(knots) {
  const n = knots.length;
  const x = knots.map((k) => k[0]);
  const y = knots.map((k) => k[1]);
  const gap = (i) => (i === n - 1 ? x[0] + 1 - x[n - 1] : x[i + 1] - x[i]);
  const secant = (i) => (y[(i + 1) % n] - y[i]) / gap(i);
  const slope = x.map((_, i) => {
    const before = (i + n - 1) % n;
    const s0 = secant(before);
    const s1 = secant(i);
    if (s0 * s1 <= 0) return 0;
    const h0 = gap(before);
    const h1 = gap(i);
    return (3 * (h0 + h1)) / ((2 * h1 + h0) / s0 + (h1 + 2 * h0) / s1);
  });
  return (phase) => {
    let p = wrap01(phase);
    if (p < x[0]) p += 1;
    let i = n - 1;
    while (i > 0 && x[i] > p) i--;
    const h = gap(i);
    const t = (p - x[i]) / h;
    const j = (i + 1) % n;
    const t2 = t * t;
    const t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * y[i] + (t3 - 2 * t2 + t) * h * slope[i] + (3 * t2 - 2 * t3) * y[j] + (t3 - t2) * h * slope[j];
  };
}

/** Same for an open interval; constant outside it. */
export function openCurve(knots) {
  const n = knots.length;
  const slope = new Array(n).fill(0);
  for (let i = 1; i + 1 < n; i++) {
    const h0 = knots[i][0] - knots[i - 1][0];
    const h1 = knots[i + 1][0] - knots[i][0];
    const s0 = (knots[i][1] - knots[i - 1][1]) / h0;
    const s1 = (knots[i + 1][1] - knots[i][1]) / h1;
    slope[i] = s0 * s1 <= 0 ? 0 : (3 * (h0 + h1)) / ((2 * h1 + h0) / s0 + (h1 + 2 * h0) / s1);
  }
  if (n > 1) {
    slope[0] = (knots[1][1] - knots[0][1]) / (knots[1][0] - knots[0][0]);
    slope[n - 1] = (knots[n - 1][1] - knots[n - 2][1]) / (knots[n - 1][0] - knots[n - 2][0]);
  }
  return (v) => {
    if (v <= knots[0][0]) return knots[0][1];
    if (v >= knots[n - 1][0]) return knots[n - 1][1];
    let i = 0;
    while (knots[i + 1][0] < v) i++;
    const h = knots[i + 1][0] - knots[i][0];
    const t = (v - knots[i][0]) / h;
    const t2 = t * t;
    const t3 = t2 * t;
    return (
      (2 * t3 - 3 * t2 + 1) * knots[i][1] + (t3 - 2 * t2 + t) * h * slope[i] + (3 * t2 - 2 * t3) * knots[i + 1][1] + (t3 - t2) * h * slope[i + 1]
    );
  };
}

// --- vectors as plain arrays (construction code only) ---------------------------------------------------------

export const vadd = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const vsub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const vscale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const vmad = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const vdot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const vcross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const vlen = (a) => Math.hypot(a[0], a[1], a[2]);
export const vlerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export function vnorm(a) {
  const l = vlen(a);
  return l > 1e-12 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 1, 0];
}

// --- quaternions ----------------------------------------------------------------------------------------------

/** Quaternion of the matrix product Rx(a) * Rz(b) * Ry(c). */
export function quatXZY(a, b, c, out, at) {
  const ca = Math.cos(a / 2);
  const sa = Math.sin(a / 2);
  const cb = Math.cos(b / 2);
  const sb = Math.sin(b / 2);
  const cc = Math.cos(c / 2);
  const sc = Math.sin(c / 2);
  // qx * qz
  const x = sa * cb;
  const y = -sa * sb;
  const z = ca * sb;
  const w = ca * cb;
  // ... * qy
  out[at] = x * cc - z * sc;
  out[at + 1] = y * cc + w * sc;
  out[at + 2] = z * cc + x * sc;
  out[at + 3] = w * cc - y * sc;
}

/** Inverse of quatXZY: writes [a, b, c]. */
export function anglesXZY(q, at, out) {
  const x = q[at];
  const y = q[at + 1];
  const z = q[at + 2];
  const w = q[at + 3];
  const m01 = 2 * (x * y - z * w);
  const m11 = 1 - 2 * (x * x + z * z);
  const m21 = 2 * (y * z + x * w);
  const m00 = 1 - 2 * (y * y + z * z);
  const m02 = 2 * (x * z + y * w);
  out[0] = Math.atan2(m21, m11);
  out[1] = Math.asin(clamp(-m01, -1, 1));
  out[2] = Math.atan2(m02, m00);
  return out;
}

export function quatMul(a, ai, b, bi, out, o) {
  const ax = a[ai];
  const ay = a[ai + 1];
  const az = a[ai + 2];
  const aw = a[ai + 3];
  const bx = b[bi];
  const by = b[bi + 1];
  const bz = b[bi + 2];
  const bw = b[bi + 3];
  out[o] = aw * bx + ax * bw + ay * bz - az * by;
  out[o + 1] = aw * by - ax * bz + ay * bw + az * bx;
  out[o + 2] = aw * bz + ax * by - ay * bx + az * bw;
  out[o + 3] = aw * bw - ax * bx - ay * by - az * bz;
}

/** Normalised linear interpolation along the shorter arc. */
export function quatNlerp(a, ai, b, bi, t, out, o) {
  const d = a[ai] * b[bi] + a[ai + 1] * b[bi + 1] + a[ai + 2] * b[bi + 2] + a[ai + 3] * b[bi + 3];
  const s = d < 0 ? -t : t;
  const r = 1 - t;
  const x = a[ai] * r + b[bi] * s;
  const y = a[ai + 1] * r + b[bi + 1] * s;
  const z = a[ai + 2] * r + b[bi + 2] * s;
  const w = a[ai + 3] * r + b[bi + 3] * s;
  const l = 1 / Math.sqrt(x * x + y * y + z * z + w * w);
  out[o] = x * l;
  out[o + 1] = y * l;
  out[o + 2] = z * l;
  out[o + 3] = w * l;
}

/** Quaternion of the rotation part of a row-major 3x4 matrix. */
export function quatFromMatrix(m, at, out, o) {
  const m00 = m[at];
  const m01 = m[at + 1];
  const m02 = m[at + 2];
  const m10 = m[at + 4];
  const m11 = m[at + 5];
  const m12 = m[at + 6];
  const m20 = m[at + 8];
  const m21 = m[at + 9];
  const m22 = m[at + 10];
  const trace = m00 + m11 + m22;
  let x;
  let y;
  let z;
  let w;
  if (trace > 0) {
    const s = Math.sqrt(trace + 1) * 2;
    w = s / 4;
    x = (m21 - m12) / s;
    y = (m02 - m20) / s;
    z = (m10 - m01) / s;
  } else if (m00 > m11 && m00 > m22) {
    const s = Math.sqrt(1 + m00 - m11 - m22) * 2;
    w = (m21 - m12) / s;
    x = s / 4;
    y = (m01 + m10) / s;
    z = (m02 + m20) / s;
  } else if (m11 > m22) {
    const s = Math.sqrt(1 + m11 - m00 - m22) * 2;
    w = (m02 - m20) / s;
    x = (m01 + m10) / s;
    y = s / 4;
    z = (m12 + m21) / s;
  } else {
    const s = Math.sqrt(1 + m22 - m00 - m11) * 2;
    w = (m10 - m01) / s;
    x = (m02 + m20) / s;
    y = (m12 + m21) / s;
    z = s / 4;
  }
  const l = 1 / Math.sqrt(x * x + y * y + z * z + w * w);
  out[o] = x * l;
  out[o + 1] = y * l;
  out[o + 2] = z * l;
  out[o + 3] = w * l;
}

// --- 3x4 matrices in flat arrays ------------------------------------------------------------------------------

/** out[o..] = rotation of quaternion q[qi..] with translation (x, y, z). */
export function matrixFromQuat(q, qi, x, y, z, out, o) {
  const qx = q[qi];
  const qy = q[qi + 1];
  const qz = q[qi + 2];
  const qw = q[qi + 3];
  const xx = qx * qx;
  const yy = qy * qy;
  const zz = qz * qz;
  const xy = qx * qy;
  const xz = qx * qz;
  const yz = qy * qz;
  const wx = qw * qx;
  const wy = qw * qy;
  const wz = qw * qz;
  out[o] = 1 - 2 * (yy + zz);
  out[o + 1] = 2 * (xy - wz);
  out[o + 2] = 2 * (xz + wy);
  out[o + 3] = x;
  out[o + 4] = 2 * (xy + wz);
  out[o + 5] = 1 - 2 * (xx + zz);
  out[o + 6] = 2 * (yz - wx);
  out[o + 7] = y;
  out[o + 8] = 2 * (xz - wy);
  out[o + 9] = 2 * (yz + wx);
  out[o + 10] = 1 - 2 * (xx + yy);
  out[o + 11] = z;
}

/** out = a * b for affine 3x4 matrices. `out` must not overlap the inputs. */
export function matMul(a, ai, b, bi, out, o) {
  for (let r = 0; r < 12; r += 4) {
    const x = a[ai + r];
    const y = a[ai + r + 1];
    const z = a[ai + r + 2];
    out[o + r] = x * b[bi] + y * b[bi + 4] + z * b[bi + 8];
    out[o + r + 1] = x * b[bi + 1] + y * b[bi + 5] + z * b[bi + 9];
    out[o + r + 2] = x * b[bi + 2] + y * b[bi + 6] + z * b[bi + 10];
    out[o + r + 3] = x * b[bi + 3] + y * b[bi + 7] + z * b[bi + 11] + a[ai + r + 3];
  }
}

/** Inverse of a rigid 3x4 matrix (rotation plus translation). */
export function matInvertRigid(m, mi, out, o) {
  const tx = m[mi + 3];
  const ty = m[mi + 7];
  const tz = m[mi + 11];
  for (let r = 0; r < 3; r++) {
    const a = m[mi + r];
    const b = m[mi + 4 + r];
    const c = m[mi + 8 + r];
    out[o + r * 4] = a;
    out[o + r * 4 + 1] = b;
    out[o + r * 4 + 2] = c;
    out[o + r * 4 + 3] = -(a * tx + b * ty + c * tz);
  }
}

/** Apply a 3x4 matrix to a point given as an array. */
export function transformPoint(m, at, p) {
  return [
    m[at] * p[0] + m[at + 1] * p[1] + m[at + 2] * p[2] + m[at + 3],
    m[at + 4] * p[0] + m[at + 5] * p[1] + m[at + 6] * p[2] + m[at + 7],
    m[at + 8] * p[0] + m[at + 9] * p[1] + m[at + 10] * p[2] + m[at + 11],
  ];
}

/** Rotate a direction (no translation). */
export function transformDir(m, at, p) {
  return [
    m[at] * p[0] + m[at + 1] * p[1] + m[at + 2] * p[2],
    m[at + 4] * p[0] + m[at + 5] * p[1] + m[at + 6] * p[2],
    m[at + 8] * p[0] + m[at + 9] * p[1] + m[at + 10] * p[2],
  ];
}

/** Rotate a direction by the transpose, i.e. from world into the frame of a rigid matrix. */
export function inverseDir(m, at, p) {
  return [
    m[at] * p[0] + m[at + 4] * p[1] + m[at + 8] * p[2],
    m[at + 1] * p[0] + m[at + 5] * p[1] + m[at + 9] * p[2],
    m[at + 2] * p[0] + m[at + 6] * p[1] + m[at + 10] * p[2],
  ];
}

/** 3x4 matrix with the given columns and origin, as a plain array. */
export const matrixOf = (x, y, z, p) => [x[0], y[0], z[0], p[0], x[1], y[1], z[1], p[1], x[2], y[2], z[2], p[2]];

/** Rotation matrix (3x4, no translation) Rx(a) * Rz(b) * Ry(c) as a plain array. */
export function rotationXZY(a, b, c) {
  const q = [0, 0, 0, 1];
  quatXZY(a, b, c, q, 0);
  const m = new Array(12);
  matrixFromQuat(q, 0, 0, 0, 0, m, 0);
  return m;
}
