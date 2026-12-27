// Riding, driving and being driven.
//
// A figure is posed from a seat anchor of src/traffic/specs.js and the present state of the vehicle: hands go to the
// grips, which turn with the handlebar, feet to the pedals, which turn with the crank, or to the floor. Everything is
// solved by inverse kinematics, so a rider fits any vehicle whose anchors a body can reach; ridePose() says how far off
// it is where one cannot.
//
// SEAT FRAME. Poses are given in the frame of the seat: origin on the ground plane of the vehicle under the seat, +z the way
// the seat faces. Matrix of a figure = vehicle root * seatMatrix(seat, sitting).
//
// The bar and the hands on it turn about the steering head that the specification gives. ASSUMED, because the traffic module
// does not publish it (see CRANK): at crank angle 0 the left pedal is in front, at the height of the axle, and goes down next.
//
// WHAT A POSE DEPENDS ON: only on the inputs that RIDE_INPUTS names for its posture. `traffic.stateOf(slot)` can be passed as
// the state as it is; add `phase` (one turn in 8 to 12 seconds, a different start for everybody) and `lean`.
//   bench, pillion   nothing but `phase`, and the lean of a two-wheeler, so little that beyond 15 m one pose per person will do
//   wheel            `phase` and a little of `steer` (head and shoulders): one pose per person is enough behind glass
//   bars, ride       hands and shoulders follow `steer`, the left foot goes down with `still`; between changes only `phase`
//   cycle            legs follow `crank`: a new pose for every picture while the pedals turn
//   push             steps follow `rear`, the angle of the wheel: a new pose for every picture while the cart rolls
// Poses that differ only in `phase` can be baked once for a few phases, or kept for some seconds. stateOf() reports `still` as
// 0 or 1: let it slide from one to the other within about 0.4 s, or feet jump.

import { gripPoint } from './props.js';
import { makeGait, strideLength } from './gait.js';
import { DEG, clamp, lerp, smoothstep, vadd, vcross, vdot, vlen, vmad, vscale, vsub, wrap01 } from './mathx.js';
import { SIDES, axisOf as axis, bendTrunk, handOnThigh, holdBar, holdHead, layHand, placeFoot, signOf } from './limbs.js';
import { Pose } from './skeleton.js';

/** MODELLED. radius: length of a crank arm; left: angle of the left pedal at crank 0, from straight up, forwards; sole: height of the sole above the pedal axle. */
export const CRANK = Object.freeze({ radius: 0.165, left: Math.PI / 2, sole: 0.014 });

/** Metres by which a saddle may be higher than the legs are long before the hips sink, and how far they can. */
const SINK = [0.05, 0.034];

/** Hip joints above the surface sat on, for a stature of 1.65 m. */
const SEAT_TO_HIP = 0.092;

/** Fields of the state that the pose of each posture depends on, see above. Those in brackets matter only close by. */
export const RIDE_INPUTS = Object.freeze({
  bench: ['phase'], pillion: ['phase', 'lean'], wheel: ['phase', 'steer'], bars: ['phase', 'steer', 'still', 'lean'], ride: ['phase', 'steer', 'still', 'lean'],
  cycle: ['phase', 'crank', 'steer', 'still', 'lean'], push: ['phase', 'rear', 'still'],
});

/** How far the bar bends back towards the rider at the grips, degrees. */
const SWEEP = { bicycle: 16, cycle_rickshaw: 14, scooter: 10, motorcycle: 10, auto_rickshaw: 5, battery_rickshaw: 5 };

/**
 * @typedef {object} RideState
 * @property {number} [steer]  handlebar, radians, left positive
 * @property {number} [crank]  radians, forwards positive
 * @property {number} [rear]   angle of the rear wheel, radians, forwards positive; may start again after full turns
 * @property {number} [lean]   of the vehicle, radians, right positive
 * @property {number} [still]  0 rolling .. 1 standing: riders of two-wheelers put the left foot down
 * @property {number} [phase]  0..1, slow life: breathing, looking about
 * @property {number} [look]   degrees to the left that the head is turned
 */

/** Turning point and axis of the handlebar in the vehicle frame, null for types without one. */
export const steeringOf = (type, spec) => spec.steering ?? null;

/** Women in saris and other long wraps sit sideways behind the driver, feet to the left. */
export const sitsSideways = (seat, skirt) => seat.posture === 'pillion' && skirt;

const yawOf = (seat, sideways) => seat.yaw + (sideways ? Math.PI / 2 : 0);

/** Placement of the seat frame in the vehicle frame, row-major 3 x 4. */
export function seatMatrix(seat, sideways = false, out = new Float64Array(12)) {
  const a = yawOf(seat, sideways);
  const [s, c] = [Math.sin(a), Math.cos(a)];
  out.set([c, 0, s, seat.at[0], 0, 1, 0, 0, -s, 0, c, seat.at[2]]);
  return out;
}

const rotate = (p, { pivot, axis }, angle) => {
  const v = vsub(p, pivot);
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const across = vcross(axis, v);
  return vadd(pivot, vadd(vadd(vscale(v, c), vscale(across, s)), vscale(axis, vdot(axis, v) * (1 - c))));
};

/** Slope of the foot on the pedal, toes up positive; `a` from the top of the circle, forwards. MODELLED after the usual ankling. */
const pedalSlope = (a) => -15 - 9 * Math.cos(a - 245 * DEG);

/** How fast somebody walks behind a cart, for the shape of the steps; their number follows the wheel. */
const PUSHING = 0.9;
const pushers = new Map();

/**
 * The walk of somebody who pushes a cart. A whole number of strides goes into one turn of the wheel, so the steps go on
 * evenly when its angle starts again from 0. `back`: how far he stays behind the place the seat names, to have the arms
 * almost straight.
 */
function pusherOf(rig, type, spec, seat) {
  const key = `${rig.name} ${type}`;
  let p = pushers.get(key);
  if (!p) {
    const round = 2 * Math.PI * spec.wheelRear;
    const usual = strideLength(PUSHING, rig.stature);
    const strides = Math.max(1, Math.round(round / (0.85 * usual)));
    const gait = makeGait(rig, PUSHING, { strideScale: round / strides / usual, stoop: 15, armSwing: 0, toeOut: 8, width: 0.11, crouch: 0.012 });
    const pose = new Pose(rig);
    const arm = rig.body.upperArm + rig.body.foreArm + rig.body.hand * 0.5;
    let back = -0.3;
    for (const phase of [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875]) {
      gait.pose(phase, pose);
      seat.hands.forEach(([x, y, z], j) => {
        // Farthest forward that the shoulder keeps this much of the arm's length to the grip.
        const s = pose.positionOf(`upperarm_${SIDES[j]}`);
        const flat = Math.hypot(x - seat.at[0] - s[0], y - s[1]);
        back = Math.max(back, z - seat.at[2] - s[2] - Math.sqrt(Math.max(0, (0.94 * arm) ** 2 - flat * flat)));
      });
    }
    pushers.set(key, (p = { gait, strides, back }));
  }
  return p;
}

/**
 * @param {import('./skeleton.js').Pose} pose receives the pose, in the seat frame
 * @param {string} type vehicle type of SPECS
 * @param {any} spec SPECS[type]
 * @param {number} k which seat
 * @param {RideState} [state]
 * @param {{skirt?: boolean, stoop?: number, manner?: number, steering?: {pivot: number[], axis: number[]} | null}} [o]
 *   skirt: wears a long garment round both legs; manner: small variation, 0..2
 * @returns {{short: number, sideways: boolean}} short: metres by which a hand or foot misses its place, 0 when all is well
 */
export function ridePose(pose, type, spec, k, state = {}, { skirt = false, stoop = 0, manner = 0, steering = steeringOf(type, spec) } = {}) {
  const seat = spec.seats[k];
  // What the posture does not depend on is not even looked at, so that others can rely on it.
  const needs = RIDE_INPUTS[seat.posture];
  const given = (key) => (needs.includes(key) ? (state[key] ?? 0) : 0);
  const [steer, crank, rear, lean, still, phase] = [given('steer'), given('crank'), given('rear'), given('lean'), given('still'), given('phase')];
  const { look = 0 } = state;
  const { rig } = pose;
  const size = rig.stature / 1.65;
  const sideways = sitsSideways(seat, skirt);
  const yaw = yawOf(seat, sideways);
  const [sy, cy] = [Math.sin(yaw), Math.cos(yaw)];
  const local = ([x, y, z]) => {
    const [dx, dz] = [x - seat.at[0], z - seat.at[2]];
    return [dx * cy - dz * sy, y, dx * sy + dz * cy];
  };
  const across = ([x, y, z]) => [x * cy - z * sy, y, x * sy + z * cy];
  const wave = Math.sin(2 * Math.PI * phase);
  const wave2 = Math.sin(4 * Math.PI * phase + 1.1);
  const base = (seat.torso ?? 0) / DEG + stoop * 0.6;
  const hip = seat.at[1] + SEAT_TO_HIP * size;
  let short = 0;
  const note = (m) => {
    if (m > short) short = m;
  };

  pose.neutral();

  // --- behind the driver or on a bench ---------------------------------------------------------------------------------
  if (seat.posture === 'bench' || seat.posture === 'pillion') {
    const facing = sideways ? -24 : 0; // side-saddle: shoulders turned the way the vehicle goes
    pose.root[0] = 0.003 * wave;
    pose.root[1] = hip;
    pose.root[2] = 0.012;
    bendTrunk(pose, { forward: base + 1.2 * wave2 + (seat.posture === 'bench' ? 0 : 4), side: 1.2 * wave - lean * 0.35 / DEG, turn: facing + 2 * wave, pelvis: 0.6, round: seat.posture === 'bench' ? 9 : 7 });
    pose.solve();
    holdHead(pose, { look: look + facing * 1.4 + 9 * wave * (manner === 1 ? 1.6 : 1), nod: 3 + 2 * wave2 });
    pose.solve();
    if (sideways) {
      const foot = local([seat.at[0] + 0.33, seat.feet[0][1], seat.at[2] + 0.05]);
      note(placeFoot(pose, 'l', vadd(foot, [0.055, 0, -0.01]), { out: 6, pitch: -12, pole: [0.1, 0.6, 1] }));
      note(placeFoot(pose, 'r', vadd(foot, [-0.075, 0.015, 0.02]), { out: 0, pitch: -14, pole: [0, 0.6, 1] }));
      handOnThigh(pose, 'l', { t: 0.6 });
      handOnThigh(pose, 'r', { t: 0.7 });
      return { short, sideways };
    }
    seat.feet.forEach((f, i) => note(placeFoot(pose, SIDES[i], local(f), { out: seat.posture === 'pillion' ? 14 : 9, pitch: seat.posture === 'pillion' ? -13 : 0, pole: seat.posture === 'pillion' ? [signOf(SIDES[i]) * 0.55, 0.6, 1] : [signOf(SIDES[i]) * 0.12, 0.7, 1] })));
    if (seat.posture === 'bench' && manner === 2) {
      // Hands folded in the lap.
      const lap = [0, hip + 0.045 * size, 0.2 * size];
      layHand(pose, 'l', vadd(lap, [0.012, 0.02, 0]), [-0.8, -0.1, 0.5], [0, 1, 0.25], { curl: 30 });
      layHand(pose, 'r', vadd(lap, [-0.012, 0.045, 0.012]), [0.8, -0.1, 0.5], [0, 1, 0.25], { curl: 30 });
    } else for (const side of SIDES) handOnThigh(pose, side, { t: side === 'l' ? 0.7 : 0.6 + 0.08 * manner });
    return { short, sideways };
  }

  // --- walking behind a cart -------------------------------------------------------------------------------------------
  if (seat.posture === 'push') {
    const { gait, strides, back } = pusherOf(rig, type, spec, seat);
    const step = wrap01((rear / (2 * Math.PI)) * strides);
    gait.pose(step, pose);
    pose.root[2] += back;
    pose.solve();
    const halt = smoothstep(0, 1, still);
    if (halt > 0) SIDES.forEach((side, j) => {
      // Standing still: the foot in the air is put down where it is, the other one stays.
      const q = wrap01(step + j / 2);
      if (q <= gait.toeOff) return;
      const ball = pointAt(pose, `foot_${side}`, [0, -rig.body.ankle, rig.body.ball]);
      note(placeFoot(pose, side, [ball[0], ball[1] * (1 - halt), ball[2]], { out: 8, pitch: gait.pitch(q) * (1 - halt) }));
      pose.set(`toes_${side}`, gait.toeBend(q) * (1 - halt));
    });
    holdHead(pose, { look: look + 6 * wave * (manner === 1 ? 2 : 1), nod: 2 + 1.5 * wave2 });
    pose.solve();
    SIDES.forEach((side, j) => {
      const s = signOf(side);
      note(holdBar(pose, side, local(seat.hands[j]), across([-s, 0, 0]), { pole: [s * 0.5, -0.9, -0.3], extend: 16 }));
    });
    pose.solve();
    return { short, sideways };
  }

  // --- drivers ---------------------------------------------------------------------------------------------------------
  const cycling = seat.posture === 'cycle';
  const down = spec.leans ? smoothstep(0, 1, still) : 0; // foot on the ground
  const low = cycling && down > 0; // a saddle is too high for that: stand astride in front of it
  const ground = [0.27 * size + 0.05, 0, low ? 0.2 : 0.1];

  // Grips, turned with the bar.
  const turnBar = (p) => (steering ? rotate(p, steering, steer) : p);
  const grips = seat.hands.map((h) => local(turnBar(h)));
  const sweep = (SWEEP[type] ?? 0) * DEG;
  const bars = SIDES.map((side) => {
    if (seat.posture === 'wheel') return across([0, Math.cos(25 * DEG), -Math.sin(25 * DEG)]); // thumbs up on the rim
    const s = signOf(side);
    const rest = [-s * Math.cos(sweep), 0.04, Math.sin(sweep)];
    if (!steering) return across(rest);
    return across(vsub(turnBar(rest), turnBar([0, 0, 0])));
  });

  // Pedals.
  const angleOf = (side) => crank + CRANK.left + (side === 'l' ? 0 : Math.PI);
  const pedal = (side) => {
    const a = angleOf(side);
    const c = seat.feet[side === 'l' ? 0 : 1];
    return local([c[0], c[1] + CRANK.radius * Math.cos(a) + CRANK.sole, c[2] + CRANK.radius * Math.sin(a)]);
  };

  const beat = cycling ? Math.cos(angleOf('l')) * (1 - down) : 0; // 1: left pedal at the top
  // The hips sink towards the pedal that is down, more so on a high saddle.
  const lowest = cycling ? seat.feet[0][1] - CRANK.radius : 0;
  const stretch = cycling ? clamp((hip - lowest - rig.legLength * 1.03) / 0.05, 0, 1) : 0;
  const rock = -beat * (2 + 5.5 * stretch);
  // Whoever is short for the saddle sits on its nose and lets the hips sink.
  const sink = cycling ? clamp(hip - lowest - rig.legLength * 1.0 - SINK[0], 0, SINK[1]) : 0;

  const settle = (extra) => {
    pose.root[0] = lerp(0.006 * size * -beat, low ? 0.05 : 0.03, down);
    pose.root[1] = lerp(hip - sink - 0.004 * Math.abs(beat), low ? Math.min(hip, rig.legLength * 0.985) : hip - 0.012, down);
    pose.root[2] = lerp(0.012 + sink, low ? 0.13 : 0.03, down);
    const turn = steer * 0.32 / DEG;
    bendTrunk(pose, { forward: base + extra + 0.8 * wave2, side: rock * 0.35 + (down * 4) - lean * 0.25 / DEG, turn, pelvis: cycling ? 0.55 : 0.5, round: cycling ? 3 : 6 });
    pose.set('pelvis', (base + extra) * (cycling ? 0.55 : 0.5) - (cycling ? 3 : 6), rock + down * 5, 0);
    pose.solve();
  };

  // Lean forwards or back until the arms are neither stretched nor folded.
  const arm = rig.body.upperArm + rig.body.foreArm + rig.body.hand * 0.5;
  let extra = 0;
  settle(extra);
  for (let i = 0; i < 14; i++) {
    const far = Math.max(...SIDES.map((side, j) => vlen(vsub(grips[j], pose.positionOf(`upperarm_${side}`))))) / arm;
    const wanted = seat.posture === 'wheel' ? 0.84 : 0.93;
    const step = clamp((far - wanted) * 60, -3, 3);
    if (Math.abs(step) < 0.25) break;
    extra = clamp(extra + step, -14, 24);
    settle(extra);
  }
  holdHead(pose, { look: clamp(look + steer * 0.75 / DEG + 5 * wave * (manner === 1 ? 2 : 1), -70, 70), nod: 2 + 1.5 * wave2, tilt: lean * 0.5 / DEG });
  pose.solve();

  for (const [j, side] of SIDES.entries()) {
    const s = signOf(side);
    if (cycling) {
      const a = angleOf(side);
      const on = pedal(side);
      const stand = down > 0 && side === 'l';
      const at = stand ? vadd(vsub(vscale(on, 1 - down), vscale(ground, -down)), [0.1 * Math.sin(Math.PI * down), 0.05 * Math.sin(Math.PI * down), 0]) : on;
      note(placeFoot(pose, side, at, { out: 5, pitch: stand ? lerp(pedalSlope(a), 0, down) : pedalSlope(a), pole: [s * (stand ? 0.4 : 0.06), 0.3, 1] }));
    } else {
      const on = local(seat.feet[j]);
      const stand = down > 0 && side === 'l';
      const at = stand ? vadd(vsub(vscale(on, 1 - down), vscale(ground, -down)), [0.08 * Math.sin(Math.PI * down), 0.05 * Math.sin(Math.PI * down), 0]) : on;
      const astride = seat.posture === 'ride' ? 0.4 : spec.leans ? 0.18 : 0.3;
      note(placeFoot(pose, side, at, { out: seat.posture === 'ride' ? 12 : 8, pitch: seat.posture === 'wheel' ? 24 : seat.posture === 'ride' ? -8 : 0, pole: [s * astride, 0.6, 1] }));
      if (stand) {
        // Whoever is short for the seat stands on the ball of the foot: the toes lie flat, however far the foot points down. A tenth
        // more, because the shoe follows its toe joint not quite all the way and its tip would stay a few millimetres in the ground.
        const dip = Math.asin(clamp(-axis(pose, 'foot_l', 2)[1], 0, 1)) / DEG;
        pose.set('toes_l', clamp(dip * 1.1, 0, 65) * down);
        pose.solve();
      }
    }
  }
  for (const [j, side] of SIDES.entries()) {
    const s = signOf(side);
    note(holdBar(pose, side, grips[j], bars[j], { pole: seat.posture === 'wheel' ? [s * 0.55, -0.8, -0.1] : [s * (cycling ? 0.3 : 0.5), -0.9, -0.25], extend: cycling ? 10 : 14 }));
  }
  return { short, sideways };
}

/** Where the hands and feet of a solved rider really are: middle of the fists and balls of the feet, in the vehicle frame. */
export function contactsOf(pose, spec, k, sideways = false) {
  const m = seatMatrix(spec.seats[k], sideways);
  const out = (p) => [m[0] * p[0] + m[2] * p[2] + m[3], p[1], m[8] * p[0] + m[10] * p[2] + m[11]];
  return {
    hands: SIDES.map((side) => out(pointAt(pose, `hand_${side}`, gripPoint(pose.rig.body, side)))),
    feet: SIDES.map((side) => out(pointAt(pose, `foot_${side}`, [0, -pose.rig.body.ankle, pose.rig.body.ball]))),
  };
}

function pointAt(pose, joint, p) {
  const [x, y, z] = pose.positionOf(joint);
  const [a, b, c] = [0, 1, 2].map((i) => axis(pose, joint, i));
  return vmad(vmad(vmad([x, y, z], a, p[0]), b, p[1]), c, p[2]);
}
