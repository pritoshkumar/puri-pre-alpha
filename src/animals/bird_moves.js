// What crows and pigeons do, as functions of time like those in moves.js: each sets a pose for a phase between 0 and 1.
//
// Standing: `rest`, `peck`, `walk`, `hop` (crows), `launch` crouches and jumps off, `settle` is what follows a landing. Flying: `flap`, the same leaning into
// a bend as `flap_l` and `flap_r`, `rise` for the first strokes and `land` for the last ones. All of them share their phase: 0 is the top of a stroke, so one
// can be blended into another at any time, and a bird that glides stops at the phase GLIDE.
//
// Published are the wing beats a second of pigeons and of other crows (docs/references/animals.md); how far the wings swing, how a bird holds its body and
// when it turns its head is modelled. A pigeon that walks holds its head still over the ground for most of each step and then moves it forward at once.

import { smoothstep, wrap01 } from '../people/mathx.js';

const TAU = 2 * Math.PI;
const SIDES = [['l', 1], ['r', -1]];
const mix = (a, b, t) => a + (b - a) * t;
/** 1 at a moment of the loop, 0 from `width` before to `width` after it. */
const flick = (t, at, width) => { const d = Math.abs(wrap01(t - at + 0.5) - 0.5) / width; return d >= 1 ? 0 : 0.5 + 0.5 * Math.cos(Math.PI * d); };

/** Values that are held and changed at once, as birds move their heads. keys: [when, ...values]; `quick`: share of the loop that a change takes. */
function held(t, keys, quick) {
  let k = keys.length - 1;
  while (k > 0 && keys[k][0] > t) k--;
  const [now, before] = [keys[k], keys[(k + keys.length - 1) % keys.length]];
  const f = smoothstep(0, quick, wrap01(t - now[0]));
  return now.slice(1).map((v, i) => mix(before[i + 1], v, f));
}
/** Smooth values between keys [when, value]. */
function through(t, keys) {
  let k = 0;
  while (k + 2 < keys.length && keys[k + 1][0] <= t) k++;
  return mix(keys[k][1], keys[k + 1][1], smoothstep(keys[k][0], keys[k + 1][0], t));
}

/** Where a bird looks: degrees to the left, down and to the side, shared by neck and head. */
function gaze(pose, look, bend, lean, neck = 0, head = 0) {
  pose.turn('neck', neck + bend * 0.35, look * 0.42, lean * 0.4).turn('head', head + bend * 0.65, look * 0.58, lean * 0.6);
}

const CROW_LOOKS = [[0, 0, 0, 0], [0.09, 52, 4, 0], [0.18, 34, -12, 0], [0.29, -46, 0, 8], [0.41, -18, 12, 0], [0.49, 12, -8, -12], [0.62, 58, 7, 0], [0.73, -36, -6, 0], [0.87, -8, 3, 0]];
const PIGEON_LOOKS = [[0, 0, 0, 0], [0.12, 30, 3, 0], [0.26, 44, -5, 0], [0.38, -14, 2, 5], [0.55, -42, 3, 0], [0.68, -20, -6, 0], [0.84, 16, 4, 0]];

const rest = (looks, quick) => (pose, t) => {
  pose.stand('l').stand('r');
  const [look, bend, lean] = held(t, looks, quick);
  const breath = Math.sin(TAU * 3 * t);
  // Now and then it sits lower, or shakes its wings into place.
  const low = flick(t, 0.52, 0.16);
  const shake = flick(t, 0.56, 0.02) + flick(t, 0.59, 0.02);
  pose.root = [0, -0.004 * low + 0.0004 * breath, 0];
  pose.turn('body', 0.5 * breath + 3 * low, look * 0.04, 0);
  pose.both('arm', -2 * shake, 0, 5 * shake);
  pose.turn('tail', -7 * (flick(t, 0.2, 0.018) + flick(t, 0.91, 0.018)) + 1.5 * low, 0, 0);
  gaze(pose, look, bend - 2 * low, lean);
};

/** Degrees below the horizon at which the bill points when it touches the ground. */
const STEEP = 58;
/** The bill goes down to the ground: the body tips over the hips, and the neck reaches as far as it has to. */
function reachDown(pose, { shape: { bill } }, share, tip, look) {
  const [z, y] = bill[bill.length - 1];
  const to = (neck) => {
    pose.stand('l').stand('r');
    pose.root = [0, -0.012 * share, -0.006 * share];
    pose.turn('body', tip * share, 0, 0).turn('tail', -10 * share, 0, 0).turn('neck', neck * share, look * 0.4, 0).turn('head', (STEEP - tip - neck) * share, look * 0.6, 0);
    pose.solve();
    const { m } = pose;
    return m[12 * 2 + 5] * y + m[12 * 2 + 6] * z + m[12 * 2 + 7];
  };
  let [lo, hi] = [-20, 120];
  if (share > 0) {
    // Height of the bill for this share of the way down.
    const want = mix(y, 0.004, share);
    for (let k = 0; k < 14; k++) {
      const middle = (lo + hi) / 2;
      if (to(middle) > want) lo = middle;
      else hi = middle;
    }
  }
  to((lo + hi) / 2);
}
const PECKS = [[0, 0], [0.1, 0.8], [0.17, 1], [0.23, 0.82], [0.29, 1], [0.35, 0.8], [0.42, 1], [0.5, 0.75], [0.62, 0], [1, 0]];
const peck = (tip, looks, quick) => (pose, t, animal) => {
  const share = through(t, PECKS);
  reachDown(pose, animal, share, tip, held(t, looks, quick)[0] * (1 - share));
};
const AFTER_PECK = [[0, 0], [0.1, 0], [0.68, 32], [0.82, -26], [0.95, 0]];

/**
 * Two steps. The feet stay where they are on the ground while the body goes on over them.
 * @param {{ground: number, lift: number, sway: number, still: number, bob: number}} o ground: share of a stride that a foot stands; still: share of a step that
 *   the head stands still over the ground; bob: how much of the way of the body it makes up for, 0..1; low: metres that it goes down, so that the legs reach
 *   the ground before and behind it
 */
const walk = ({ ground, lift, sway, still, bob, low }) => (pose, t, { stride, shape: { places } }) => {
  SIDES.forEach(([side, s]) => {
    const u = wrap01(t + (s > 0 ? 0 : 0.5));
    const half = (stride * ground) / 2;
    if (u < ground) pose.stand(side, 0, 0, half - stride * u, 0);
    else {
      const f = (u - ground) / (1 - ground);
      pose.stand(side, 0, lift * Math.sin(Math.PI * f), mix(-half, half, smoothstep(0, 1, f)), 34 * Math.sin(Math.PI * Math.min(1, f * 1.25)));
    }
  });
  // Over the foot that stands.
  const over = Math.sin(TAU * (t - (ground - 0.5) / 2));
  pose.root = [0.003 * sway * over, 0.0018 * Math.cos(2 * TAU * (t - ground / 2)) - low, 0];
  pose.turn('body', 2, 0, 1.6 * sway * over).turn('tail', -2, -3 * over, 0);
  const step = stride / 2;
  const u = wrap01(2 * t);
  const reach = (step * still * bob) / 2;
  const ahead = u < still ? reach - (2 * reach * u) / still : mix(-reach, reach, smoothstep(0, 1, (u - still) / (1 - still)));
  const long = Math.hypot(places.head[1] - places.neck[1], places.head[2] - places.neck[2]);
  const bend = (Math.asin(Math.max(-0.9, Math.min(0.9, ahead / long))) * 180) / Math.PI;
  pose.turn('neck', bend + 2, 0, -0.8 * sway * over).turn('head', -bend - 4, 0, -0.8 * sway * over);
};

/** Both feet at once. */
const hop = (ground, high) => (pose, t, { stride }) => {
  const half = (stride * ground) / 2;
  const air = Math.max(0, (t - ground) / (1 - ground));
  const up = 4 * air * (1 - air);
  const low = t < ground ? Math.sin((Math.PI * t) / ground) : 0;
  const z = t < ground ? half - stride * t : mix(-half, half, smoothstep(0.1, 1, air));
  for (const [side] of SIDES) pose.stand(side, 0, up * high * 0.75, z, 38 * up);
  pose.root = [0, high * up - 0.009 * low, 0];
  pose.turn('body', 5 - 12 * up + 6 * low, 0, 0).both('arm', 0, 0, 5 * up).turn('tail', 5 * up - 4 * low, 0, 0).turn('neck', 5 * up, 0, 0).turn('head', 5 * up - 6 * low, 0, 0);
};

const launch = (pose, t) => {
  const low = flick(t, 0.42, 0.4);
  const off = smoothstep(0.5, 1, t);
  pose.stand('l', 0, 0, 0, 30 * off).stand('r', 0, 0, 0, 30 * off);
  pose.root = [0, -0.02 * low + 0.022 * off, 0.012 * off];
  pose.turn('body', 12 * low - 28 * off, 0, 0).both('arm', 0, 0, 5 * low + 8 * off).turn('tail', 20 * off - 6 * low, 0, 0).turn('neck', 14 * off + 4 * low, 0, 0).turn('head', 12 * off - 14 * low, 0, 0);
};
const settle = (pose, t) => {
  const f = 1 - smoothstep(0, 0.55, t);
  const low = flick(t, 0.28, 0.26);
  const shake = flick(t, 0.62, 0.1) + flick(t, 0.8, 0.09);
  pose.stand('l').stand('r');
  pose.root = [0, 0.012 * f - 0.014 * low, 0.004 * f];
  pose.turn('body', -20 * f + 9 * low, 0, 0).both('arm', -2 * shake, 0, 9 * f + 5 * shake).turn('tail', 17 * f - 9 * low, 0, 0).turn('neck', 10 * f, 0, 0).turn('head', 10 * f - 6 * low, 0, 0);
};

// --- in the air --------------------------------------------------------------------------------------------------------

/** Share of a beat for the stroke downwards. */
const DOWN = 0.54;
/** Phase of the beat at which the wings are held for gliding: a little above the shoulders with a crow, more so with a pigeon. */
export const GLIDE = Object.freeze({ crow: 0.25, pigeon: 0.19 });

/** What a wing beat looks like, in degrees. middle, swing: of the wing round the shoulder; droop, fold: of the hand in the stroke upwards. */
const STROKE = {
  crow: {
    flap: { pitch: -4, middle: 7, swing: 33, droop: 26, fold: 34, twist: 9, heave: 0.009, fan: 3, tail: 0 },
    rise: { pitch: -34, middle: 12, swing: 58, droop: 34, fold: 48, twist: 12, heave: 0.012, fan: 14, tail: -6 },
    land: { pitch: -42, middle: 20, swing: 44, droop: 30, fold: 40, twist: 4, heave: 0.01, fan: 24, tail: -8, legs: 1 },
  },
  pigeon: {
    flap: { pitch: -5, middle: 9, swing: 42, droop: 30, fold: 44, twist: 10, heave: 0.005, fan: 2, tail: 0 },
    rise: { pitch: -40, middle: 12, swing: 70, droop: 32, fold: 56, twist: 12, heave: 0.007, fan: 18, tail: -8 },
    land: { pitch: -50, middle: 18, swing: 52, droop: 30, fold: 46, twist: 4, heave: 0.006, fan: 28, tail: -8, legs: 1 },
  },
};

const beat = (o, lean = 0) => (pose, t) => {
  const down = t < DOWN;
  const f = down ? t / DOWN : (t - DOWN) / (1 - DOWN);
  /** 1 at the top of the stroke, -1 at the bottom; and how fast the wing moves, -1..1, downwards positive. */
  const at = (down ? 1 : -1) * Math.cos(Math.PI * f);
  const speed = (down ? 1 : -1) * Math.sin(Math.PI * f);
  const [fall, lift] = [Math.max(0, speed), Math.max(0, -speed)];
  pose.root = [0, -o.heave * Math.cos(TAU * t), 0];
  pose.turn('body', o.pitch, 0, lean);
  pose.both('arm', o.twist * fall - 12 * lift, 7 * at + 5 * lift - 3, o.middle + o.swing * at);
  pose.both('hand', -8 * lift, o.fold * lift - 4 * fall, 9 * fall - o.droop * lift);
  pose.turn('tail', o.tail + 1.5 * at, 0, 0).both('fan', 0, -o.fan, 0);
  // The head keeps level and looks where it flies.
  pose.turn('neck', -o.pitch * 0.45, 0, -lean * 0.3).turn('head', -o.pitch * 0.5, 0, -lean * 0.4);
  if (o.legs) pose.both('thigh', -78, 0, 0).both('shank', -24, 0, 0).both('foot', -20, 0, 0);
};
/** Degrees of leaning in the clips for bends. */
export const BANK = 38;
const BEAT = 16;
const flying = (kind) => {
  const { flap, rise, land } = STROKE[kind];
  const seconds = 1 / BEATS[kind];
  return [['flap', beat(flap)], ['flap_l', beat(flap, -BANK)], ['flap_r', beat(flap, BANK)], ['rise', beat(rise)], ['land', beat(land)]].map(([name, set]) => ({ name, seconds, frames: BEAT, set }));
};
/** Wing beats a second. */
export const BEATS = Object.freeze({ crow: 3.7, pigeon: 6 });

/** @type {Record<string, import('./moves.js').Move[]>} */
export const BIRD_MOVES = {
  crow: [
    { name: 'rest', seconds: 8, frames: 80, set: rest(CROW_LOOKS, 0.018) },
    { name: 'peck', seconds: 2.3, frames: 34, set: peck(50, AFTER_PECK, 0.05) },
    { name: 'walk', seconds: 0.54, frames: 16, stride: 0.165, set: walk({ ground: 0.6, lift: 0.018, sway: 2, still: 0.5, bob: 0.45, low: 0.008 }) },
    { name: 'hop', seconds: 0.36, frames: 12, stride: 0.19, set: hop(0.42, 0.042) },
    { name: 'launch', seconds: 0.28, frames: 8, once: true, set: launch },
    { name: 'settle', seconds: 0.6, frames: 12, once: true, set: settle },
  ],
  crow_flying: flying('crow'),
  pigeon: [
    { name: 'rest', seconds: 8, frames: 64, set: rest(PIGEON_LOOKS, 0.022) },
    { name: 'peck', seconds: 1.9, frames: 30, set: peck(46, AFTER_PECK, 0.05) },
    { name: 'walk', seconds: 0.41, frames: 16, stride: 0.145, set: walk({ ground: 0.58, lift: 0.013, sway: 1.1, still: 0.6, bob: 1, low: 0.009 }) },
    { name: 'launch', seconds: 0.24, frames: 7, once: true, set: launch },
    { name: 'settle', seconds: 0.55, frames: 11, once: true, set: settle },
  ],
  pigeon_flying: flying('pigeon'),
};
