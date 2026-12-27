// Cloth joints: how a long garment (sari, lungi, kurta, kameez, dhoti) lies round two moving legs.
//
// A skirt that is skinned to the thigh and shin bones splits or caves in between the legs and the leading shin comes
// through its front. Here three rings of six cloth joints (mid thigh, knee, just above the ankle) are placed ROUND BOTH
// LEGS TOGETHER for every pose: each joint sits where a plane coming from its direction would first touch one of the legs,
// i.e. on the convex hull of the pair. The garment's vertices follow two neighbouring joints of two neighbouring rings.
//
// Two situations are blended:
//   upright   the cloth hangs: rings are horizontal and every strip of cloth keeps its length from the waist down
//   seated    (also squatting, pedalling) the cloth follows the thighs: rings are perpendicular to the legs
//
// This is a geometric rule, not a cloth simulation: there are no waves, only an optional lag added when clips are baked.

import { BODY_JOINTS, DRAPE_DIRECTIONS, JOINT, JOINT_COUNT, Pose, drapeHeights } from './skeleton.js';
import { DEG, clamp, lerp, matMul, matrixOf, quatFromMatrix, quatNlerp, matrixFromQuat, smoothstep, vadd, vcross, vdot, vlen, vlerp, vmad, vnorm, vscale, vsub } from './mathx.js';

const RINGS = 3;
const SIDES = 6;
const LEFT = { thigh: JOINT.thigh_l * 12, shin: JOINT.shin_l * 12, foot: JOINT.foot_l * 12 };
const RIGHT = { thigh: JOINT.thigh_r * 12, shin: JOINT.shin_r * 12, foot: JOINT.foot_r * 12 };
/** Sharpness of the change-over from one leg to the other, metres. */
const SOFTNESS = 0.022;
const UP = [0, 1, 0];

const point = (w, at) => [w[at + 3], w[at + 7], w[at + 11]];
const column = (w, at, c) => [w[at + c], w[at + 4 + c], w[at + 8 + c]];

/** Half thickness of leg and cloth for the three rings. */
const ringRadius = (rig) => {
  const k = rig.stature / 1.6;
  return [0.092 * k, 0.078 * k, 0.074 * k];
};

/** Spare width of the cloth in front and behind: it does not wrap tightly round one leg. Metres per metre of stature. */
const SPARE = 0.021;
/** How much of the way back behind the hips the cloth is taken along, ring by ring. */
const TRAIL = [1, 0.96, 0.95];
/** Cloth that is held off at its lower end hangs nearly straight above it: share of the hollow behind the knees that is filled. */
const TAUT = 0.75;
/**
 * Each side of the cloth lies on the leg on its own side. Where the other leg is further out it is pulled along by this share,
 * behind and in front: enough to enclose the inner side of that leg, and no more.
 */
const PULLED = [0.74, 0.55];
/** Distance of the cloth from thigh, knee and shin when it lies on a lap, relative to hanging cloth. */
const LAP = [0.66, 0.72, 0.9];

/** In front and behind, each joint stays this much on its own side instead of moving over to the other leg. */
const OWN_SIDE = 0.55;

/** Place on the pair of circles that lies furthest in direction (ux, uz); coordinates across and to the front. */
function touch(al, bl, ar, br, u0, u1, r) {
  const dl = u0 * al + u1 * bl;
  const dr = u0 * ar + u1 * br;
  const wl = 1 / (1 + Math.exp(clamp((dr - dl) / SOFTNESS, -40, 40)));
  return [al * wl + ar * (1 - wl) + r * u0, bl * wl + br * (1 - wl) + r * u1, wl];
}

/** Sideways place of a joint in front or behind: the cloth stays broader there than the one leg it lies on. */
function broad(a, angle, al, r, spare) {
  const s = Math.sin(angle);
  const own = Math.sign(s) * Math.abs(al) + r * s;
  return lerp(a, own, OWN_SIDE * Math.min(1, 2 * Math.abs(Math.cos(angle)))) + Math.sign(s) * spare * Math.abs(Math.cos(angle));
}

/** Point of a leg's centre line at a height, following hip, knee, ankle; the ankle when the leg does not reach down to it. */
function legAt(w, side, y) {
  const hip = point(w, side.thigh);
  const knee = point(w, side.shin);
  const ankle = point(w, side.foot);
  if (y >= knee[1]) return vlerp(hip, knee, clamp((hip[1] - y) / Math.max(1e-3, hip[1] - knee[1]), 0, 1));
  return vlerp(knee, ankle, clamp((knee[1] - y) / Math.max(1e-3, knee[1] - ankle[1]), 0, 1));
}

/** Rotation (columns) that takes direction a to direction b by the shortest way. */
function shortestArc(a, b) {
  const v = vcross(a, b);
  const c = vdot(a, b);
  const k = 1 / (1 + Math.max(c, -0.99));
  const [x, y, z] = v;
  return [
    [c + x * x * k, z + x * y * k, -y + x * z * k],
    [-z + x * y * k, c + y * y * k, x + y * z * k],
    [y + x * z * k, -x + y * z * k, c + z * z * k],
  ];
}

/** Where the strips of a hanging cloth are at the three rings: metres across and to the front of the pelvis. */
function hangingRings(w, heights, radii, across, spare, lift) {
  const x = vnorm([across[0], 0, across[2]]);
  const f = vcross(x, UP);
  const hips = point(w, 0);
  const rows = radii.map((r, ring) => {
    const [cl, cr] = [LEFT, RIGHT].map((side) => vsub(legAt(w, side, heights[ring] + lift), hips));
    const c = vlerp(cl, cr, 0.5);
    const [a0, b0] = [vdot(c, x), vdot(c, f)];
    const [al, bl] = [vdot(cl, x) - a0, vdot(cl, f) - b0];
    return DRAPE_DIRECTIONS.map((angle) => {
      const [s, t] = [Math.sin(angle), Math.cos(angle)];
      let [a, b] = touch(al, bl, -al, -bl, s, t, r);
      const own = (s > 0 ? bl : -bl) + r * t;
      b = b0 + lerp(b, own + (b - own) * PULLED[t < 0 ? 0 : 1], Math.min(1, 2 * Math.abs(t)));
      if (b < -r) b = -r + (b + r) * TRAIL[ring];
      a = a0 + broad(a, angle, al, r, spare);
      return [a, b];
    });
  });
  const part = (heights[0] - heights[1]) / (heights[0] - heights[2]);
  DRAPE_DIRECTIONS.forEach((angle, k) => {
    const straight = lerp(rows[0][k][1], rows[2][k][1], part);
    if (Math.cos(angle) < 0.1 && rows[1][k][1] > straight) rows[1][k][1] = lerp(rows[1][k][1], straight, TAUT);
  });
  return { x, f, rows };
}

const qa = [0, 0, 0, 1];
const qb = [0, 0, 0, 1];

/**
 * World matrices of the cloth joints for a solved pose.
 * @param {Pose} pose
 * @param {Float64Array} out 18 matrices of 12 numbers
 * @param {null | {positions: number[][][], waist: number[][]}} rest cloth joint positions in the bind pose; null while finding them
 * @returns {number[][][]} positions [ring][direction]
 */
export function solveDrape(pose, out, rest) {
  const { rig, world: w } = pose;
  const heights = drapeHeights(rig.body);
  const radii = ringRadius(rig);
  const spare = SPARE * rig.stature;
  const across = vnorm(column(w, 0, 0));
  const flex = (hip) => {
    // Angle between the thigh and straight down, forward positive, in the pelvis frame.
    const d = vscale(column(w, hip, 1), -1);
    return Math.atan2(vdot(d, column(w, 0, 2)), -vdot(d, column(w, 0, 1))) / DEG;
  };
  const hang = rest === null ? 1 : 1 - smoothstep(38, 68, (Math.abs(flex(LEFT.thigh)) + Math.abs(flex(RIGHT.thigh))) / 2);

  const falls = hang > 0 ? hangingRings(w, heights, radii, across, spare, w[7] - rig.body.hip) : null;
  const positions = [];
  let above = rest === null ? null : rest.waist.map((p) => vadd(vadd(vscale(column(w, 0, 0), p[0]), vscale(column(w, 0, 1), p[1])), vmad(point(w, 0), column(w, 0, 2), p[2])));
  let aboveRest = rest === null ? null : rest.waist.map((p) => [p[0], p[1] + rig.body.hip, p[2]]);

  for (let ring = 0; ring < RINGS; ring++) {
    const r = radii[ring];
    const row = [];

    // Hanging: horizontal section at the ring's height below the waist.
    let hanging = null;
    if (hang > 0) {
      const { x, f, rows } = falls;
      hanging = rows[ring].map(([a, b], k) => {
        const p = vadd(vmad(point(w, 0), x, a), vscale(f, b));
        if (rest === null) return { p: [p[0], heights[ring], p[2]], x: [1, 0, 0], y: UP, z: [0, 0, 1] };
        const strip = vlen(vsub(rest.positions[ring][k], aboveRest[k]));
        const side = Math.hypot(p[0] - above[k][0], p[2] - above[k][2]);
        p[1] = above[k][1] - Math.sqrt(Math.max(strip * strip - side * side, 0.3 * strip * strip));
        const yaw = [x, UP, f];
        const from = vnorm(vsub(aboveRest[k], rest.positions[ring][k]));
        const turned = vadd(vadd(vscale(yaw[0], from[0]), vscale(yaw[1], from[1])), vscale(yaw[2], from[2]));
        const [ex, ey, ez] = shortestArc(vnorm(turned), vnorm(vsub(above[k], p)));
        const rotate = (v) => vadd(vadd(vscale(ex, v[0]), vscale(ey, v[1])), vscale(ez, v[2]));
        return { p, x: rotate(x), y: rotate(UP), z: rotate(f) };
      });
    }

    // Following the legs: section perpendicular to them.
    let following = null;
    if (hang < 1) {
      const centre = (side) => {
        if (ring === 0) return vlerp(point(w, side.thigh), point(w, side.shin), 0.5);
        if (ring === 1) return point(w, side.shin);
        const t = 1 - (heights[2] - rig.body.ankle) / rig.shank;
        return vlerp(point(w, side.shin), point(w, side.foot), t);
      };
      const front = (side) => {
        const thigh = column(w, side.thigh, 2);
        const shin = column(w, side.shin, 2);
        return ring === 0 ? thigh : ring === 1 ? vnorm(vadd(thigh, shin)) : shin;
      };
      const cl = centre(LEFT);
      const cr = centre(RIGHT);
      const c = vlerp(cl, cr, 0.5);
      let f = vadd(front(LEFT), front(RIGHT));
      f = vnorm(vmad(f, across, -vdot(f, across)));
      const y = vcross(f, across);
      const d = vsub(cl, c);
      const [al, bl, el] = [vdot(d, across), vdot(d, f), vdot(d, y)];
      following = DRAPE_DIRECTIONS.map((angle) => {
        // Over the lap the cloth lies on the thighs with its own weight.
        const low = r * lerp(1, LAP[ring], Math.max(0, Math.cos(angle)));
        const [a0, b, wl] = touch(al, bl, -al, -bl, Math.sin(angle), Math.cos(angle), low);
        const a = broad(a0, angle, al, r, spare);
        return { p: vmad(vmad(vmad(c, across, a), f, b), y, el * (2 * wl - 1)), x: across, y, z: f };
      });
    }

    for (let k = 0; k < SIDES; k++) {
      const at = (ring * SIDES + k) * 12;
      const h = hanging?.[k];
      const g = following?.[k];
      const only = g ? (h ? null : g) : h;
      if (only) {
        out.set(matrixOf(only.x, only.y, only.z, only.p), at);
        row.push(only.p);
      } else {
        quatFromMatrix(matrixOf(g.x, g.y, g.z, g.p), 0, qa, 0);
        quatFromMatrix(matrixOf(h.x, h.y, h.z, h.p), 0, qb, 0);
        quatNlerp(qa, 0, qb, 0, hang, qa, 0);
        const p = vlerp(g.p, h.p, hang);
        matrixFromQuat(qa, 0, p[0], p[1], p[2], out, at);
        row.push(p);
      }
    }
    positions.push(row);
    above = row;
    aboveRest = rest === null ? null : rest.positions[ring];
  }
  return positions;
}

/** Cloth joints in the bind pose, and the waist points (relative to the pelvis joint) from which the cloth hangs. */
const rests = new Map();
export function drapeRest(rig) {
  let rest = rests.get(rig);
  if (!rest) {
    const k = rig.stature / 1.6;
    const waist = DRAPE_DIRECTIONS.map((a) => [0.145 * k * Math.sin(a), 0.03 * k, 0.105 * k * Math.cos(a)]);
    const positions = solveDrape(new Pose(rig).copy(rig.bind).solve(), new Float64Array(RINGS * SIDES * 12), null);
    rests.set(rig, (rest = { positions, waist }));
  }
  return rest;
}

const cloth = new Float64Array(RINGS * SIDES * 12);

/**
 * Skinning matrices (joint matrix times inverse bind matrix) of a solved pose, for all joints including cloth.
 * @param {Pose} pose
 * @param {Float32Array | Float64Array} out JOINT_COUNT x 12 numbers from index `at`
 */
export function skinMatrices(pose, out, at = 0) {
  const { rig, world } = pose;
  for (let j = 0; j < BODY_JOINTS; j++) matMul(world, j * 12, rig.inverseBind, j * 12, out, at + j * 12);
  const rest = drapeRest(rig);
  solveDrape(pose, cloth, rest);
  for (let ring = 0; ring < RINGS; ring++) {
    for (let k = 0; k < SIDES; k++) {
      const s = (ring * SIDES + k) * 12;
      const o = at + (BODY_JOINTS + ring * SIDES + k) * 12;
      const [px, py, pz] = rest.positions[ring][k];
      for (let r = 0; r < 12; r += 4) {
        out[o + r] = cloth[s + r];
        out[o + r + 1] = cloth[s + r + 1];
        out[o + r + 2] = cloth[s + r + 2];
        out[o + r + 3] = cloth[s + r + 3] - cloth[s + r] * px - cloth[s + r + 1] * py - cloth[s + r + 2] * pz;
      }
    }
  }
  return out;
}

export const MATRICES_LENGTH = JOINT_COUNT * 12;
