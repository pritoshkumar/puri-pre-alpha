// Legs that reach for the ground: from where a foot should be to the angles of the joints above it.
//
// A leg bends in one plane. That plane hangs on the top of the shoulder blade or on the hip and swings out sideways as a whole, which is all that a
// bend in the way or a sway of the trunk asks for. The shoulder blade turns a little with the foreleg; elbow and shoulder give way together. In the
// hind leg stifle and hock can only bend together, as in the living animal. Knees of the forelegs are straight while they carry and are bent only as
// far as the caller says. The foot ends up as it is wanted in the street, whatever the trunk above it does.

import { DEG, clamp, quatFromMatrix, quatMul } from '../people/mathx.js';
import { JOINT } from './rig.js';

/** Chains of joints: parent, first joint that turns, then the bones down to the fetlock or the ball of the foot, then the foot itself. */
const LEGS = Object.freeze({
  front: (n) => ({ parent: 'chest', blade: `scapula_${n}`, upper: `humerus_${n}`, middle: `radius_${n}`, lower: `cannon_${n}`, foot: `foot_${n}` }),
  hind: (n) => ({ parent: 'pelvis', blade: null, upper: `femur_${n}`, middle: `tibia_${n}`, lower: `shank_${n}`, foot: `toe_${n}` }),
});

const turnYZ = ([y, z], a) => [y * Math.cos(a) - z * Math.sin(a), y * Math.sin(a) + z * Math.cos(a)];
/** Quaternion of a turn about x, y or z. */
const about = (axis, a) => { const q = [0, 0, 0, Math.cos(a / 2)]; q[axis] = Math.sin(a / 2); return q; };
const times = (a, b) => { const q = [0, 0, 0, 0]; quatMul(a, 0, b, 0, q, 0); return q; };

/** Which way a joint gives when the leg gets shorter: [middle, lower] in degrees per degree. Positive bends swing what hangs down backwards. */
const GIVE = Object.freeze({ front: [-1, 0], hind: [1, -0.92] });

/**
 * Put a foot somewhere.
 * @param {import('./rig.js').Pose} pose trunk already solved (`pose.solve()` after it was last moved)
 * @param {'front' | 'hind'} which @param {'l' | 'r'} side
 * @param {[number, number]} target height and z, in the model, of the joint above the foot (fetlock, ball of the foot)
 * @param {{x?: number, yaw?: number, knee?: number, foot?: number, swing?: number}} [o] x: how far to the left of its usual line the foot is, metres;
 *   yaw: which way it points, radians to the left; knee: extra bend of the lower joint in degrees, positive as the joint bends; foot: how far the
 *   foot is tipped, degrees, positive when the toe points down and back; swing: share of the leg's turn that the shoulder blade makes
 */
export function plant(pose, which, side, target, { x = 0, yaw = 0, knee = 0, foot = 0, swing = 0.4 } = {}) {
  const { rig } = pose;
  const names = LEGS[which](side);
  const place = (name) => rig.place(name);
  // The target seen from the trunk, in the numbers of the bind pose.
  const w = JOINT[names.parent] * 12;
  const { world } = pose;
  const parent = place(names.parent);
  const end = place(names.foot);
  const d = [end[0] + x - world[w + 3], target[0] - world[w + 7], target[1] - world[w + 11]];
  const goal3 = [0, 1, 2].map((c) => world[w + c] * d[0] + world[w + 4 + c] * d[1] + world[w + 8 + c] * d[2] + parent[c]);
  // The plane of the leg, swung out until the foot is as far to the side as it should be.
  const root = place(names.blade ?? names.upper);
  const [cx, gx, gy] = [end[0] - root[0], goal3[0] - root[0], goal3[1] - root[1]];
  const down = Math.sqrt(Math.max(1e-6, gx * gx + gy * gy - cx * cx));
  const lean = Math.atan2(gy, gx) - Math.atan2(-down, cx);
  const goal = [root[1] - down, goal3[2]];

  const flat = (name) => { const p = place(name); return [p[1], p[2]]; };
  const [mid, low, last] = [flat(names.middle), flat(names.lower), flat(names.foot)];
  let top = flat(names.upper);
  let blade = 0;
  if (names.blade) {
    // The blade follows the direction of the whole leg.
    const [a, b] = [Math.atan2(last[1] - root[2], root[1] - last[0]), Math.atan2(goal[1] - root[2], root[1] - goal[0])];
    blade = clamp(-(b - a) * swing, -0.35, 0.35);
    const t = turnYZ([top[0] - root[1], top[1] - root[2]], blade);
    top = [root[1] + t[0], root[2] + t[1]];
  }
  const start = flat(names.upper);
  const bones = [[mid[0] - start[0], mid[1] - start[1]], [low[0] - mid[0], low[1] - mid[1]], [last[0] - low[0], last[1] - low[1]]];
  const [gm, gl] = GIVE[which];
  const extra = (which === 'front' ? knee : -knee) * DEG;
  const far = Math.hypot(goal[0] - top[0], goal[1] - top[1]);
  const reach = (f) => {
    const p = turnYZ(bones[1], gm * f);
    const q = turnYZ(bones[2], gm * f + gl * f + extra);
    return [bones[0][0] + p[0] + q[0], bones[0][1] + p[1] + q[1]];
  };
  // The more the joints bend, the nearer the foot.
  let [lo, hi] = [-0.45, 2.2];
  for (let i = 0; i < 24; i++) {
    const m = (lo + hi) / 2;
    if (Math.hypot(...reach(m)) > far) lo = m;
    else hi = m;
  }
  const f = (lo + hi) / 2;
  const [ey, ez] = reach(f);
  const turn = Math.atan2(goal[1] - top[1], goal[0] - top[0]) - Math.atan2(ez, ey);
  const round = Math.atan2(Math.sin(turn), Math.cos(turn));
  if (names.blade) {
    pose.set(names.blade, times(about(2, lean), about(0, blade)));
    pose.turn(names.upper, (round - blade) / DEG);
  } else pose.set(names.upper, times(about(2, lean), about(0, round)));
  pose.turn(names.middle, (gm * f) / DEG);
  pose.turn(names.lower, (gl * f + extra) / DEG);
  // The foot as it is wanted in the street, seen from the bone above it.
  const above = [0, 0, 0, 1];
  quatFromMatrix(world, w, above, 0);
  const shank = times(above, times(about(2, lean), about(0, round + gm * f + gl * f + extra)));
  pose.set(names.foot, times([-shank[0], -shank[1], -shank[2], shank[3]], times(about(1, yaw), about(0, foot * DEG))));
  return far - Math.hypot(ey, ez);
}
