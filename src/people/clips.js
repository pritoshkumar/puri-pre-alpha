// All animation as baked skinning matrices, for the GPU and for tests.
//
//   const library = new ClipLibrary();          // plans every clip: names, frame numbers, durations, strides. No matrices yet
//   while (library.prepare(4) < 1) await frame  // bakes for about 4 ms at a time
//   library.data                                // Float32Array: row x JOINT_COUNT x 12, rows of 3 x 4 matrices (bind -> posed)
//   library.adopt(data)                         // instead of preparing: the table as baked elsewhere, for example by a worker
//   const set = library.set('woman', 'bag');    // {walks: Clip[], idle: Clip, ...}
//   const row = rowAt(set.idle, 0.3);           // 812.4: 60 % of row 812 and 40 % of row 813
//
// A CLIP is a run of rows in that table: {name, first, frames, loop, duration, stride, speed}. Phase 0..1 covers it once.
// A loop of N frames has N + 1 rows, the last one the same as the first, so a phase is always one number, a row with a
// fraction, and the renderer blends the two rows next to it. Walking clips have a `stride`: their phase advances by distance / (stride * scale), never by
// time, and because all walks of a set share phase 0 (left heel strike) they can be blended with one common phase. The foot
// that stands then keeps standing, for the stride of a blend is the blend of the strides.
//
// SETS are named by skeleton and by what the arms are busy with (`manner`): see MANNERS.

import { MATRICES_LENGTH, skinMatrices } from './drape.js';
import { makeGait } from './gait.js';
import { holdHead } from './limbs.js';
import * as poses from './poses.js';
import { Pose, RIGS } from './skeleton.js';
import { clamp, lerp, smoothstep, wrap01 } from './mathx.js';
import { PUT_DOWN, fromFist, fromPalms } from './resting.js';
import { trolleyMatrix } from './trolley.js';

/**
 * @typedef {object} Clip
 * @property {string} name
 * @property {number} first     number of its first row in the library
 * @property {number} frames    steps between its first and its last row
 * @property {boolean} loop     the last row is the same as the first
 * @property {number} duration  seconds
 * @property {number} stride    metres per loop at scale 1; 0 for clips that stay in place
 * @property {number} speed     metres per second it is made for
 */

const WALK_FRAMES = 32;

/** How each skeleton carries itself. `speeds`: the walks that are baked, m/s. Ages as in the regression of the gait. */
const BUILDS = {
  man: { age: 36, male: true, stoop: 1, speeds: [0.45, 0.85, 1.2, 1.55], style: {} },
  woman: { age: 34, male: false, stoop: 0, speeds: [0.42, 0.78, 1.08, 1.4], style: { strideScale: 0.95, toeOut: 5, width: 0.078 } },
  elder_man: { age: 72, male: true, stoop: 11, speeds: [0.35, 0.6, 0.9], style: { strideScale: 0.88, armSwing: 0.7, width: 0.11, toeOut: 9, crouch: 0.007 } },
  elder_woman: { age: 70, male: false, stoop: 13, speeds: [0.35, 0.58, 0.85], style: { strideScale: 0.86, armSwing: 0.65, width: 0.1, toeOut: 8, crouch: 0.007 } },
  child: { age: 10, male: true, stoop: 0, speeds: [0.45, 0.85, 1.15, 1.6], style: { armSwing: 1.1, width: 0.075 } },
  small_child: { age: 6, male: true, stoop: 0, speeds: [0.4, 0.75, 1.05, 1.45], style: { armSwing: 1.15, width: 0.07, strideScale: 0.95 } },
};

/**
 * In a sari or a lungi people take shorter steps and lift their feet less (MODELLED). Such sets have walks of their own and
 * share everything else with the ordinary one; `only`: nobody in other clothes uses that manner.
 */
const WRAPPED = {
  short: 0.89,
  low: 0.34,
  sets: { man: ['plain'], woman: ['plain', 'lead', 'bag', 'load', 'offering', 'broom'], elder_woman: ['plain', 'offering'] },
  only: { woman: ['load', 'offering'], elder_woman: ['plain', 'offering'] },
};

/** Loops that stay in place: function, seconds, frames. */
const STILL = {
  idle: [poses.idle, 11, 44],
  hands: [poses.idleHands, 12, 44],
  talk: [poses.talk, 8, 64],
  talk2: [poses.talkBoth, 9, 72],
  look: [poses.lookAbout, 10, 40],
  browse: [poses.browse, 9, 54],
  vend: [poses.vendStanding, 9, 72],
  counter: [poses.counter, 13, 60],
  sit: [poses.sitStep, 12, 40],
  sit_talk: [poses.sitTalk, 9, 72],
  sit_high: [(pose, p, b) => poses.sitStep(pose, p, b, poses.HIGH_SEAT), 12, 40],
  ground: [poses.sitGround, 12, 40],
  vend_ground: [poses.vendGround, 9, 72],
  squat: [poses.squat, 12, 40],
  call: [poses.call, 11, 48],
  photo: [poses.photo, 8, 24],
  sip: [poses.sip, 10, 60],
  namaste: [poses.namaste, 12, 60],
  hips: [poses.hips, 13, 36],
  folded: [poses.folded, 14, 36],
  chin: [poses.chin, 13, 36],
  clasped: [poses.clasped, 12, 36],
  aside_l: [poses.asideLeft, 9, 48],
  aside_r: [poses.asideRight, 10, 48],
  point: [poses.point, 9, 48],
  sweep: [poses.sweep, 3.3, 84],
};
/** Changes of posture from standing (`idle` at phase 0): goal, seconds, frames, bow. */
const CHANGES = { to_sit: ['sit', 1.7, 20, 30], to_sit_high: ['sit_high', 1.6, 20, 26], to_ground: ['ground', 2.4, 28, 34], to_squat: ['squat', 1.5, 18, 16] };

const UPRIGHT = ['idle', 'talk', 'look'];
const WAITS = ['hands', 'hips', 'folded', 'chin', 'clasped', 'aside_l', 'aside_r'];
const SEATED = ['sit', 'sit_talk', 'to_sit', 'sit_high', 'to_sit_high'];
const GROUND = ['ground', 'to_ground'];
/**
 * What each skeleton can do in each manner. plain: arms free; bag: something hangs from the right hand; strap: bag over the left
 * shoulder; load: basket on the head; stick: in the right hand; lead: holds a child with the left hand; held: the child;
 * case: suitcase on wheels; phone, cup, paper, broom: in the right hand, the paper in both; offering: a bowl or basket on both palms.
 * The things themselves: things.js.
 */
const MANNERS = {
  man: {
    plain: [...UPRIGHT, ...WAITS, 'point', 'talk2', 'browse', 'vend', 'counter', 'vend_ground', ...SEATED, ...GROUND, 'squat', 'to_squat', 'namaste'],
    bag: [...UPRIGHT, 'hips', 'aside_l', 'aside_r', 'browse'], lead: ['idle', 'hips'], offering: ['idle', 'look'],
    case: UPRIGHT, phone: ['idle', 'call', 'photo'], cup: ['idle', 'sip', 'talk', 'sit', 'to_sit'], paper: ['idle', 'sit', 'to_sit', 'sit_high', 'to_sit_high'],
    broom: ['idle', 'sweep'],
  },
  woman: {
    plain: [...UPRIGHT, ...WAITS, 'point', 'talk2', 'browse', 'vend', 'counter', 'vend_ground', ...SEATED, ...GROUND, 'namaste'],
    bag: [...UPRIGHT, 'hips', 'aside_l', 'aside_r', 'browse'], strap: [...UPRIGHT, 'hips', 'aside_l', 'aside_r', 'browse'], load: ['idle'], lead: ['idle', 'hips'], offering: ['idle', 'look'],
    case: UPRIGHT, phone: ['idle', 'call', 'photo'], cup: ['idle', 'sip', 'talk', 'sit', 'to_sit'], broom: ['idle', 'sweep'],
  },
  elder_man: {
    plain: [...UPRIGHT, 'hands', 'hips', 'clasped', 'aside_l', 'aside_r', 'browse', ...SEATED, ...GROUND, 'namaste'], bag: UPRIGHT, stick: [...UPRIGHT, 'browse', ...SEATED],
    cup: ['idle', 'sip', 'sit', 'to_sit'], paper: ['idle', 'sit', 'to_sit', 'sit_high', 'to_sit_high'],
  },
  elder_woman: { plain: [...UPRIGHT, 'hands', 'aside_l', 'aside_r', 'browse', ...SEATED, ...GROUND, 'vend_ground', 'namaste'], offering: ['idle', 'look'] },
  child: { plain: [...UPRIGHT, 'browse', ...GROUND], held: ['idle'] },
  small_child: { plain: [...UPRIGHT, ...GROUND], held: ['idle'] },
};

/** Nobody walks about with a full glass, behind a newspaper or with a broom: these sets borrow the ordinary walk. */
const STAYS = new Set(['cup', 'paper', 'broom']);

/** Everything a pose needs to know about its person. @returns {poses.Bearing} */
export const bearingOf = (rig, manner = 'plain') => ({ stoop: BUILDS[rig].stoop, male: BUILDS[rig].male && !rig.includes('child'), manner });

/** Walking in a manner: the gait, then the busy arm. */
export function walkPose(gait, phase, pose, bearing) {
  gait.pose(phase, pose);
  const { manner } = bearing;
  if (manner === 'plain') return pose;
  const k = pose.rig.stature / 1.65;
  const w = 2 * Math.PI * phase;
  if (manner === 'load') {
    // The load rides level; the trunk moves underneath it.
    holdHead(pose, { upright: 1, nod: 0 });
    pose.solve();
  }
  if (manner === 'stick') {
    // The stick is put down with the opposite foot and stays where it is while the body passes over it.
    const lifted = 0.56;
    const p = wrap01(phase + 0.02);
    const ahead = 0.3 * k;
    let z = ahead - p * gait.stride;
    let y = 0;
    if (p > lifted) {
      const u = (p - lifted) / (1 - lifted);
      const from = ahead - lifted * gait.stride;
      z = lerp(from, ahead, smoothstep(0, 1, u)) - Math.sin(Math.PI * u) * 0.02 * k;
      y = 0.055 * k * Math.sin(Math.PI * u) ** 1.3;
    }
    return poses.busyArm(pose, bearing, k, { tip: [-0.235 * k, y, z], swing: 0.3 * (z - 0.05 * k) });
  }
  // Whoever still looks at his telephone goes slowly; at full pace it is at the ear.
  return poses.busyArm(pose, bearing, k, { swing: 1 - 5 * Math.cos(w + Math.PI), walks: true, use: gait.speed < 0.5 ? 'text' : 'call' });
}

export class ClipLibrary {
  /** @param {{rigs?: string[]}} [o] rigs: only these skeletons, for tests */
  constructor({ rigs = Object.keys(MANNERS) } = {}) {
    /** @type {Map<string, Record<string, any>>} */
    this.sets = new Map();
    /** Rows of the table. */
    this.rowCount = 0;
    /** One entry per clip: how to pose its frames. */
    this.jobs = [];
    for (const rig of rigs) for (const manner of Object.keys(MANNERS[rig])) this.#plan(rig, manner);
    /**
     * Rows for what stands or rolls on the ground (things.js). still: every joint where it is in the bind pose; trolley: from
     * standing beside its owner to rolling behind him; down: what was in a hand stands on the ground, by manner and skeleton.
     */
    this.things = Object.freeze({
      still: this.#add('still', 1, { loop: false, duration: 1 }, { matrix: () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0] }),
      trolley: this.#add('trolley', 9, { loop: false, duration: 1 }, { matrix: (t) => trolleyMatrix(t) }),
      down: Object.freeze(Object.fromEntries(Object.entries(PUT_DOWN).flatMap(([manner, all]) => all.map((rig) => [`${manner}/${rig}`, this.#add('down', 1, { loop: false, duration: 1 }, {
        matrix: () => (manner === 'bag' ? fromFist(rig) : fromPalms(rig, bearingOf(rig, manner))),
      })])))),
    });
    /** Matrices, allocated when baking starts. @type {Float32Array | null} */
    this.data = null;
    this.next = 0;
    this.at = 0;
  }

  #add(name, rows, { loop = true, duration, stride = 0, speed = 0 }, make) {
    const frames = loop ? rows : rows - 1;
    const clip = Object.freeze({ name, first: this.rowCount, frames, loop, duration, stride, speed });
    this.rowCount += frames + 1;
    this.jobs.push({ clip, ...make });
    return clip;
  }

  #plan(rig, manner) {
    const key = `${rig}/${manner}`;
    const only = WRAPPED.only[rig]?.includes(manner) ?? false;
    const set = { rig, manner, wrapped: only, walks: STAYS.has(manner) ? this.sets.get(`${rig}/plain`).walks : this.#walks(rig, manner, only) };
    this.#stills(set);
    this.sets.set(key, Object.freeze(set));
    if (!only && WRAPPED.sets[rig]?.includes(manner)) {
      const walks = STAYS.has(manner) ? this.sets.get(`${rig}/plain/wrapped`).walks : this.#walks(rig, manner, true);
      this.sets.set(`${key}/wrapped`, Object.freeze({ ...set, wrapped: true, walks }));
    }
  }

  #walks(rig, manner, wrapped) {
    const build = BUILDS[rig];
    const bearing = bearingOf(rig, manner);
    const swing = { bag: 0.85, stick: 0.75, strap: 0.9, load: 0.8, lead: 0.8, held: 0.7, case: 0.85, phone: 0.8, offering: 0.5 }[manner] ?? 1;
    const style = { ...build.style, age: build.age, male: build.male, stoop: build.stoop, armSwing: (build.style.armSwing ?? 1) * swing, sway: manner === 'load' ? 0.7 : 1 };
    if (wrapped) {
      style.strideScale = (style.strideScale ?? 1) * WRAPPED.short;
      style.low = WRAPPED.low;
    }
    return Object.freeze(build.speeds.map((speed, i) => {
      const gait = makeGait(RIGS[rig], speed, style);
      return this.#add(`walk${i}`, WALK_FRAMES, { duration: gait.duration, stride: gait.stride, speed }, { rig, pose: (pose, p) => walkPose(gait, p, pose, bearing) });
    }));
  }

  #stills(set) {
    const { rig, manner } = set;
    const bearing = bearingOf(rig, manner);
    for (const name of MANNERS[rig][manner]) {
      if (CHANGES[name]) {
        const [goal, duration, frames, lean] = CHANGES[name];
        let ends = null;
        set[name] = this.#add(name, frames, { loop: false, duration }, {
          rig,
          pose: (pose, t) => {
            ends ??= [STILL.idle[0], STILL[goal][0], poses.squat].map((f) => {
              const p = new Pose(RIGS[rig]);
              f(p, 0, bearing);
              return p;
            });
            if (goal !== 'ground') return poses.between(pose, ends[0], ends[1], t, { lean });
            // Down to the heels first, then onto the ground with the legs crossed.
            const half = 0.55;
            if (t < half) return poses.between(pose, ends[0], ends[2], t / half, { lean: 14 });
            return pose.copy(ends[2]).mix(ends[1], smoothstep(0, 1, (t - half) / (1 - half))).solve();
          },
        });
      } else {
        const [f, duration, frames] = STILL[name];
        set[name] = this.#add(name, frames, { duration }, { rig, pose: (pose, p) => f(pose, p, bearing) });
      }
    }
  }

  /** Clips of a skeleton in a manner. @param {boolean} [wrapped] wears a long garment round both legs, see CAST */
  set(rig, manner = 'plain', wrapped = false) {
    const key = `${rig}/${manner}`;
    const set = (wrapped && this.sets.get(`${key}/wrapped`)) || this.sets.get(key);
    if (!set) throw new Error(`ClipLibrary: ${rig} has no manner "${manner}"`);
    return set;
  }

  /**
   * Bake for about `ms` milliseconds.
   * @param {number} [ms] @param {() => number} [now]
   * @returns {number} share that is done
   */
  prepare(ms = Infinity, now = () => performance.now()) {
    this.data ??= new Float32Array(this.rowCount * MATRICES_LENGTH);
    const end = ms === Infinity ? Infinity : now() + ms;
    while (this.next < this.jobs.length) {
      const job = this.jobs[this.next];
      if (job.rig) this.pose = this.pose?.rig === RIGS[job.rig] ? this.pose : new Pose(RIGS[job.rig]);
      this.#bake(job, this.at);
      if (++this.at > job.clip.frames) {
        this.at = 0;
        this.next++;
      }
      if (end !== Infinity && now() >= end) break;
    }
    return this.next === this.jobs.length ? 1 : (this.jobs[this.next].clip.first + this.at) / this.rowCount;
  }

  /**
   * Take over a table that another library with the same skeletons has baked. From then on prepare() has nothing to do.
   * @param {Float32Array} data
   */
  adopt(data) {
    const length = this.rowCount * MATRICES_LENGTH;
    if (!(data instanceof Float32Array) || data.length !== length) {
      throw new Error(`ClipLibrary.adopt: expected a Float32Array of ${length} numbers (${this.rowCount} rows), got ${data?.constructor?.name} of ${data?.length}`);
    }
    this.data = data;
    this.next = this.jobs.length;
    this.at = 0;
    return this;
  }

  #bake({ clip, pose, matrix }, i) {
    const at = (clip.first + i) * MATRICES_LENGTH;
    if (matrix) {
      const m = matrix(clip.frames ? i / clip.frames : 0);
      for (let k = 0; k < MATRICES_LENGTH; k += 12) this.data.set(m, at + k);
      return;
    }
    if (clip.loop && i === clip.frames) {
      this.data.copyWithin(at, clip.first * MATRICES_LENGTH, (clip.first + 1) * MATRICES_LENGTH);
      return;
    }
    pose(this.pose, i / clip.frames);
    skinMatrices(this.pose, this.data, at);
  }

  /** The pose behind a clip at a phase, for tests and close-ups. */
  poseOf(clip, phase, pose) {
    const job = this.jobs.find((j) => j.clip === clip);
    job.pose(pose, clip.loop ? wrap01(phase) : clamp(phase, 0, 1));
    return pose;
  }

  /** Matrices at a row with a fraction, mixed with those at a second one: what the vertex shader does. */
  blend(rowA, rowB = rowA, mix = 0, out = new Float32Array(MATRICES_LENGTH)) {
    const { data } = this;
    out.fill(0);
    for (const [row, w] of [[rowA, 1 - mix], [rowB, mix]]) {
      if (w === 0) continue;
      const i = Math.min(this.rowCount - 1, Math.floor(row));
      const t = row - i;
      const a = i * MATRICES_LENGTH;
      const b = t > 0 ? a + MATRICES_LENGTH : a;
      for (let k = 0; k < MATRICES_LENGTH; k++) out[k] += (data[a + k] + (data[b + k] - data[a + k]) * t) * w;
    }
    return out;
  }

  /** Matrices of a clip at a phase. */
  sample(clip, phase, out) {
    return this.blend(rowAt(clip, phase), 0, 0, out);
  }

  /**
   * The table as a texture with four floats per texel: texel (3 * joint + r) of a row holds line r of the matrix. A texture is
   * limited in height, so `across` rows stand side by side: row n begins at x = (n % across) * 3 * JOINT_COUNT, y = floor(n / across).
   */
  texture(maxHeight = 2048) {
    const texels = MATRICES_LENGTH / 4;
    const across = Math.ceil(this.rowCount / maxHeight);
    const [width, height] = [across * texels, Math.ceil(this.rowCount / across)];
    const data = new Float32Array(width * height * 4);
    data.set(this.data);
    return { width, height, across, texels, data };
  }
}

/** Row with a fraction for a phase: loops go round, others stop at their ends. */
export const rowAt = (clip, phase) => clip.first + (clip.loop ? wrap01(phase) : clamp(phase, 0, 1)) * clip.frames;
