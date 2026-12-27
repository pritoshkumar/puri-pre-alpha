// What people hold, pull along or have beside them: which figure of things.js is shown where. They stand behind the people in
// the output of the crowd, each in a slot of its own, and are drawn like people.

import { CAST, CHARACTERS } from './cast.js';
import { rowAt } from './clips.js';
import { heldIn, standsAt } from './things.js';

const FREE = 0;
const HELD = 1; // in a hand: goes where the hand goes
const ROLLS = 2; // a suitcase, pulled along or standing beside its owner
const LIES = 3; // on the ground
const RESTS = 4; // put down by whoever carries it, until he gets up again

/** Metres beyond which nobody can make out what is in a hand: a telephone or a glass, and everything else. */
const SMALL = 40;
const SEEN = 75;
const small = new Set(['phone', 'cup']);

const number = new Map(CHARACTERS.map((name, i) => [name, i]));

export class Belongings {
  /**
   * @param {import('./crowd.js').Crowd} crowd
   * @param {number} first slot of its output from which on there is room for things @param {number} room how many
   */
  constructor(crowd, first, room) {
    Object.assign(this, { crowd, first, room });
    this.kind = new Uint8Array(room);
    this.owner = new Int16Array(room).fill(-1);
    /** How the arms are held for it. @type {(string | null)[]} */
    this.manner = new Array(room).fill(null);
    /** Slots in use lie below this. */
    this.used = 0;
  }

  /** @returns {number} a place in the lists, or -1 */
  #take(kind, name, owner, look) {
    let k = 0;
    while (k < this.room && this.kind[k] !== FREE) k++;
    if (k === this.room) return -1;
    const { crowd } = this;
    const s = this.first + k;
    this.used = Math.max(this.used, k + 1);
    this.kind[k] = kind;
    this.owner[k] = owner;
    crowd.character[s] = number.get(name);
    crowd.look[s] = look;
    crowd.scale[s] = 1;
    crowd.fade[s] = 0;
    return k;
  }

  drop(k) {
    if (k < 0) return;
    this.kind[k] = FREE;
    this.owner[k] = -1;
    this.crowd.active[this.first + k] = 0;
    while (this.used > 0 && this.kind[this.used - 1] === FREE) this.used--;
  }

  /** Whoever holds the arms in this manner has something in his hand. @returns {number} for drop(); -1: there is nothing, or no room */
  give(i, rig, manner) {
    const { character, look } = this.crowd;
    // Some have their bag from the beginning: it is part of the figure.
    const name = CAST[CHARACTERS[character[i]]].manner === manner ? null : heldIn(manner, rig, look[i]);
    const k = name ? this.#take(manner === 'case' ? ROLLS : HELD, name, i, this.crowd.look[i]) : -1;
    if (k >= 0) this.manner[k] = manner;
    return k;
  }

  /** Is there room for one more, with some to spare for suitcases and goods? */
  get roomy() {
    return this.used < this.room * 0.75;
  }

  /** Can this be put down on the ground for a while? */
  stands(k) {
    return k >= 0 && (this.kind[k] === RESTS || (this.kind[k] === HELD && standsAt(CHARACTERS[this.crowd.character[this.first + k]]) !== undefined));
  }

  resting(k) {
    return this.kind[k] === RESTS;
  }

  /** Put it down; it is back in the hand as soon as its owner holds the arms for it again. */
  rest(k, x, y, z, yaw) {
    const { crowd } = this;
    const s = this.first + k;
    const i = this.owner[k];
    this.kind[k] = RESTS;
    crowd.scale[s] = crowd.scale[i];
    crowd.x[s] = x;
    crowd.y[s] = y + standsAt(CHARACTERS[crowd.character[s]]) * crowd.scale[i];
    crowd.z[s] = z;
    crowd.yaw[s] = yaw;
    crowd.actors.rowA[s] = crowd.actors.rowB[s] = crowd.library.things.down[`${this.manner[k]}/${CAST[CHARACTERS[crowd.character[i]]].rig}`].first;
    crowd.actors.mix[s] = 0;
  }

  /** Whose suitcase is this? @returns {number} -1 if it is something else */
  rolling(k) {
    return this.kind[k] === ROLLS ? this.owner[k] : -1;
  }

  /** Something on the ground that belongs to a person and is there as long as he is. */
  lay(i, name, { x, y, z, yaw }, look) {
    const k = this.#take(LIES, name, i, look);
    if (k < 0) return k;
    const { crowd } = this;
    const s = this.first + k;
    crowd.x[s] = x;
    crowd.y[s] = y;
    crowd.z[s] = z;
    crowd.yaw[s] = yaw;
    crowd.actors.rowA[s] = crowd.actors.rowB[s] = crowd.library.things.still.first;
    crowd.actors.mix[s] = 0;
    return k;
  }

  /** Everything where it belongs. */
  show() {
    const { crowd, first } = this;
    const { x, y, z, yaw, scale, fade, open, active, player, actors } = crowd;
    const { trolley } = crowd.library.things;
    for (let k = 0; k < this.used; k++) {
      let kind = this.kind[k];
      if (kind === FREE) continue;
      const s = first + k;
      const i = this.owner[k];
      fade[s] = fade[i];
      open[s] = open[i];
      if (kind === RESTS && actors.goal[i].manner === this.manner[k]) kind = this.kind[k] = HELD;
      if (kind === LIES) {
        active[s] = 1;
        continue;
      }
      active[s] = kind === ROLLS || Math.abs(x[i] - player.x) + Math.abs(z[i] - player.z) < (small.has(this.manner[k]) ? SMALL : SEEN) ? 1 : 0;
      if (kind === RESTS) continue;
      x[s] = x[i];
      y[s] = y[i];
      z[s] = z[i];
      yaw[s] = yaw[i];
      scale[s] = scale[i];
      if (kind === ROLLS) {
        actors.rowA[s] = actors.rowB[s] = rowAt(trolley, actors.walking(i));
        actors.mix[s] = 0;
      } else {
        actors.rowA[s] = actors.rowA[i];
        actors.rowB[s] = actors.rowB[i];
        actors.mix[s] = actors.mix[i];
      }
    }
  }
}
