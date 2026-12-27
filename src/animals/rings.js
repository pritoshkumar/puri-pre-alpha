// The coarsest figure of a standing animal, a few pixels high on the screen. Thinning out a dense hide leaves spikes for legs when only
// a hundred triangles are allowed; here every triangle has its place: rings round the body and the legs, drawn onto the clay.

import { vadd, vcross, vdot, vmad, vnorm, vscale } from '../people/mathx.js';

/** A leg: three corners round every place given as [side, height, z, radius]. */
export const legOf = (s, places) => ({ columns: 3, stations: places.map(([x, y, z, size]) => ({ at: [s * x, y, z], size, along: [0, 1, 0], up: [0, 0, 1] })) });

/**
 * @typedef {object} Line
 * @property {number} columns   corners of every ring
 * @property {boolean} [ends]   closed at the front and at the back
 * @property {Array<{at: number[], up?: number[], along?: number[], size?: number | number[]}>} stations middle of every ring, inside the body; `up`: where its
 *   first corner lies; `along`: normal of its plane; `size`: radius, or one for
 *   every corner, when it is not to be found on the clay
 */

/** From inside a form outwards to its skin. */
function skin(form, p, d, far = 0.5) {
  let t = 0;
  let gap = form.distance(p[0], p[1], p[2]);
  if (gap >= 0) return 0.004;
  while (gap < -0.0005 && t < far) {
    t += Math.max(0.002, -gap * 0.8);
    gap = form.distance(p[0] + d[0] * t, p[1] + d[1] * t, p[2] + d[2] * t);
  }
  return Math.min(t, far);
}

/** @param {import('./clay.js').Form} form @param {Line[]} lines @returns {{points: Float64Array, triangles: Int32Array}} */
export function rings(form, lines) {
  const [P, T] = [[], []];
  const corner = (v) => [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]];
  const put = (a, b, c, middle) => {
    const [p, q, r] = [a, b, c].map(corner);
    const n = vcross(vadd(q, vscale(p, -1)), vadd(r, vscale(p, -1)));
    if (Math.hypot(...n) < 1e-9) return;
    const out = vadd(vscale(vadd(vadd(p, q), r), 1 / 3), vscale(middle, -1));
    if (vdot(n, out) >= 0) T.push(a, b, c);
    else T.push(a, c, b);
  };
  for (const { columns, stations, ends = false } of lines) {
    let before = null;
    stations.forEach(({ at, up = [0, 1, 0], along = [0, 0, 1], size = 0 }, i) => {
      const normal = vnorm(along);
      const y = vnorm(vmad(up, normal, -vdot(up, normal)));
      const x = vcross(y, normal);
      const ring = Array.from({ length: columns }, (_, k) => {
        const e = (2 * Math.PI * k) / columns;
        const d = vadd(vscale(y, Math.cos(e)), vscale(x, Math.sin(e)));
        P.push(...vmad(at, d, (Array.isArray(size) ? size[k] : size) || skin(form, at, d)));
        return P.length / 3 - 1;
      });
      if (before) {
        const middle = vscale(vadd(at, stations[i - 1].at), 0.5);
        for (let k = 0; k < columns; k++) {
          const [a, b, c, d] = [before[k], before[(k + 1) % columns], ring[(k + 1) % columns], ring[k]];
          put(a, b, c, middle);
          put(a, c, d, middle);
        }
      }
      if (ends && (i === 0 || i === stations.length - 1)) {
        const inner = stations[i === 0 ? 1 : i - 1].at;
        for (let k = 2; k < columns; k++) put(ring[0], ring[k - 1], ring[k], inner);
      }
      before = ring;
    });
  }
  return { points: Float64Array.from(P), triangles: Int32Array.from(T) };
}
