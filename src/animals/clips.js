// The table of poses of all animals, made like the people's (src/people/clips.js): one row per frame, 45 matrices of 3 x 4 numbers each,
// from the mesh as it is modelled to the pose. A loop has one row more than frames, the last like the first, so a phase never has to wrap.
//
// A table may stand behind another one: `base` is the number of rows before it, and `first` of every clip counts them.

import { clamp, wrap01 } from '../people/mathx.js';
import { MOVES } from './moves.js';
import { JOINT_COUNT, ROW, between } from './rig.js';

/**
 * @typedef {object} Clip
 * @property {string} name
 * @property {number} first      row of its first frame, `base` included
 * @property {number} frames
 * @property {boolean} loop
 * @property {number} duration   seconds
 * @property {number} stride     metres covered in one loop; 0 for other movements
 * @property {number} length     metres from the first to the last frame; 0 for movements on the spot
 * @property {import('./gait.js').Course | null} course how the animal gets on meanwhile: `course.way(phase)` metres
 */

/** Row of a clip at a phase, with a fraction. */
export const rowAt = (clip, phase) => clip.first + (clip.loop ? wrap01(phase) : clamp(phase, 0, 1)) * clip.frames;

export class AnimalClips {
  /**
   * @param {object} o
   * @param {readonly string[]} o.characters
   * @param {(name: string) => {animal: any, posture: import('./rig.js').Pose | null}} o.figure
   * @param {number} [o.base] rows of other tables before this one
   */
  constructor({ characters, figure, base = 0 }) {
    this.figure = figure;
    this.base = base;
    /** @type {Map<string, Clip>} */
    this.clips = new Map();
    this.jobs = [];
    let rows = 0;
    for (const character of characters) {
      for (const move of MOVES[character] ?? []) {
        const loop = !move.once;
        this.clips.set(`${character}/${move.name}`, { name: move.name, first: base + rows, frames: move.frames, loop, duration: move.seconds, stride: move.stride ?? 0, length: move.course?.length ?? 0, course: move.course ?? null });
        for (let k = 0; k <= move.frames; k++) this.jobs.push([character, move, k, rows + k]);
        rows += move.frames + 1;
      }
    }
    this.rowCount = rows;
    /** @type {Float32Array} */
    this.data = new Float32Array(0);
    this.done = 0;
  }

  /** @returns {Clip} */
  of(character, name) {
    const clip = this.clips.get(`${character}/${name}`);
    if (!clip) throw new Error(`There is no movement "${name}" of "${character}"`);
    return clip;
  }

  has(character, name) {
    return this.clips.has(`${character}/${name}`);
  }

  /** Work out poses for up to `ms` milliseconds. @returns {boolean} true when the table is complete */
  prepare(ms = Infinity) {
    if (this.data.length === 0) this.data = new Float32Array(this.rowCount * ROW);
    const end = ms === Infinity ? Infinity : performance.now() + ms;
    while (this.done < this.jobs.length && performance.now() < end) this.#row(...this.jobs[this.done++]);
    return this.done === this.jobs.length;
  }

  /** Take over a table made elsewhere, e.g. in a worker. */
  adopt(data) {
    if (data.length !== this.rowCount * ROW) throw new Error(`AnimalClips: a table of ${this.rowCount} rows was expected, not ${data.length / ROW}`);
    this.data = data;
    this.done = this.jobs.length;
    return this;
  }

  #row(character, move, k, row) {
    if (this.character !== character) {
      const { animal, posture } = this.figure(character);
      Object.assign(this, { character, animal, posture, pose: animal.rig.pose() });
    }
    const { pose, animal, posture } = this;
    // The last row of a loop is its first one, to the last digit.
    if (!move.once && k === move.frames) {
      this.data.copyWithin(row * ROW, (row - k) * ROW, (row - k + 1) * ROW);
      return;
    }
    pose.reset();
    move.set(pose, k / move.frames, { ...animal, stride: move.stride });
    pose.solve();
    if (posture) between(pose.m, posture.m, this.data, row * ROW);
    else this.data.set(pose.m, row * ROW);
  }
}

export { JOINT_COUNT, ROW };
