// Where a sleeve joins the bodice.
//
// A tube that is stuck into the trunk leaves a groove round the arm, as on a jointed doll. Cloth spans it. So the first rows of
// a sleeve lie on the smooth union of trunk and arm (form.js, smoothMin): they begin on the bodice where it is still the bodice
// alone, some 6 cm inside the shoulder joint, run over the filled groove and end on the arm. Down towards the armpit the union
// gets sharper, for there cloth does fold, and the inner side of the sleeve goes on into the trunk, where it is only seen when the
// arm is lifted.

import { smoothMin } from './form.js';
import { JOINT } from './skeleton.js';
import { DEG, lerp, smoothstep, transformPoint, vlen, vlerp, vmad, vnorm, vsub } from './mathx.js';

/** Steps from the bodice to the arm. */
const STEPS = [0, 0.045, 0.18, 0.38, 0.6, 0.8, 1];
/**
 * The seam. The first row lies this deep under the bodice and the next one this far above it, so that the sleeve comes out steeply:
 * two surfaces that lie almost in one another meet in a ragged line, which shows as soon as the cloth has a pattern.
 */
const UNDER = 0.005;
const OVER = 0.0036;

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Distance from a point to a triangle (C. Ericson, Real-Time Collision Detection, 5.1.5). */
function toTriangle(p, a, b, c) {
  const [ab, ac, ap] = [vsub(b, a), vsub(c, a), vsub(p, a)];
  const [d1, d2] = [dot(ab, ap), dot(ac, ap)];
  if (d1 <= 0 && d2 <= 0) return vlen(ap);
  const bp = vsub(p, b);
  const [d3, d4] = [dot(ab, bp), dot(ac, bp)];
  if (d3 >= 0 && d4 <= d3) return vlen(bp);
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return vlen(vsub(p, vmad(a, ab, d1 / (d1 - d3))));
  const cp = vsub(p, c);
  const [d5, d6] = [dot(ab, cp), dot(ac, cp)];
  if (d6 >= 0 && d5 <= d6) return vlen(cp);
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return vlen(vsub(p, vmad(a, ac, d2 / (d2 - d6))));
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) return vlen(vsub(p, vlerp(b, c, (d4 - d3) / (d4 - d3 + d5 - d6))));
  const f = 1 / (va + vb + vc);
  return vlen(vsub(p, vmad(vmad(a, ab, vb * f), ac, vc * f)));
}

/**
 * First rows of a sleeve.
 * @param {import('./form.js').Form} form
 * @param {'l' | 'r'} side
 * @param {object} o
 * @param {number} o.columns
 * @param {number} o.to                               distance from the shoulder joint, along the arm, where the sleeve is a tube
 * @param {(t: number, angle: number) => number} o.off how far the bodice is off the body at a station of the trunk
 * @param {(u: number) => number[][]} o.ring          the sleeve as a tube: its ring at a distance from the shoulder joint
 * @returns {Array<{s: number, u: number, points: number[][], normals: Array<number[] | null>, arm: number[]}>} from the bodice to
 *   the arm. s: 0 on the bodice, 1 on the arm; u: distance along the arm; normals: of the union, null: as the mesh has it;
 *   arm: by column, how far the point moves with the arm
 */
export function setIn(form, side, { columns, to, off, ring }) {
  const { limbs: k, body } = form; // children have thinner arms on a trunk that is not much narrower
  const sign = side === 'l' ? 1 : -1;
  const m = form.rig.bindWorld;
  const at = JOINT[`upperarm_${side}`] * 12;
  const joint = [m[at + 3], m[at + 7], m[at + 11]];

  const bodice = (p) => form.outside(p, off);
  const rings = [-0.02, 0, 0.03, 0.06, 0.09, 0.12, 0.16].map((u) => ring(u * k));
  const triangles = [];
  for (let r = 0; r + 1 < rings.length; r++) for (let c = 0; c < columns; c++) {
    const [p, q, s, t] = [rings[r][c], rings[r][(c + 1) % columns], rings[r + 1][c], rings[r + 1][(c + 1) % columns]];
    triangles.push([p, q, s], [q, t, s]);
  }
  const arm = (p) => triangles.reduce((d, [a, b, c]) => Math.min(d, toTriangle(p, a, b, c)), Infinity);
  const both = (p) => {
    const d = bodice(p);
    const near = form.wide(p[1]);
    // The arm is dear to ask: only where it matters.
    return d < -near ? d : smoothMin(d, arm(p), near);
  };
  const normalOf = (p, f) => {
    const h = 0.0015;
    return vnorm([0, 1, 2].map((d) => f(p.map((v, e) => (e === d ? v + h : v))) - f(p.map((v, e) => (e === d ? v - h : v)))));
  };

  const angles = Array.from({ length: columns }, (_, c) => (2 * Math.PI * c) / columns);
  // The armhole on the bodice, by the same angles as the rings of the arm: 0 in front, pi/2 on top of the shoulder. Lower down it
  // turns in under the arm.
  const hole = angles.map((a) => {
    const [up, front] = [Math.sin(a), Math.cos(a)];
    const t = 0.8 + 0.135 * up + 0.015 * up * up;
    const angle = sign * (Math.PI / 2 - (front > 0 ? 57 : 50) * DEG * front * lerp(1, 0.46, smoothstep(0.1, -0.7, up)));
    return form.trunk(form.y(t), angle, off(t, angle) - UNDER * k);
  });
  const end = ring(to);
  const start = [joint[0] - sign * 0.055 * k, joint[1] - 0.012 * k, form.curves.z(form.t(joint[1] - 0.012 * k))];
  const bend = [joint[0] + sign * 0.01 * k, joint[1], joint[2]];
  const tip = transformPoint(m, at, [0, -to, form.limb('upperarm', to / body.upperArm)[2]]);
  const rays = angles.map((_, c) => [vnorm(vsub(hole[c], start)), vnorm(vsub(end[c], tip))]);
  /** By column: 1 where the sleeve is only the arm's, inside against the trunk. */
  const inner = angles.map((a) => smoothstep(-0.5, -0.95, Math.sin(a)));

  return STEPS.map((s) => {
    const u = lerp(-0.012 * k, to, s);
    const tube = s === 1 ? end : ring(u);
    const c0 = vlerp(vlerp(start, bend, s), vlerp(bend, tip, s), s);
    const points = angles.map((_, c) => {
      if (s === 1 || inner[c] === 1) return tube[c];
      let p = hole[c];
      if (s > 0) {
        const d = vnorm(vlerp(rays[c][0], rays[c][1], s));
        let r = 0.24 * k;
        for (let i = 0; i < 40 && r > 0; i++) {
          const far = both(vmad(c0, d, r));
          r -= far * 0.85;
          if (Math.abs(far) < 2e-4) break;
        }
        // Never quite on the bodice, or both would show in turns.
        p = r > 0 ? vmad(c0, d, r + lerp(OVER, 0.0016, s) * k) : tube[c];
      }
      return vlerp(p, tube[c], inner[c]);
    });
    const normals = points.map((p, c) => (inner[c] > 0 || s === 1 ? null : normalOf(p, s === 0 ? bodice : both)));
    return { s, u, points, normals, arm: inner.map((v) => Math.max(v, smoothstep(0, 1, s))) };
  });
}
