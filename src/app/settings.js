// What the player can set, and what was saved. Whatever comes out of storage is checked: a damaged entry must never keep the
// simulation from starting, and never put anybody into a forbidden state (that part is checked by Simulation.restore).

export const DEFAULTS = Object.freeze({
  quality: 'high', // high, medium, low
  fov: 60, // vertical, degrees
  sensitivity: 1,
  invert: false,
  mouse: 'capture', // capture: the pointer is locked; drag: hold a button and move, which also works over remote desktop
  bob: 1, // strength of the head movement while walking
  traffic: 1, // 1 = as many as on an ordinary day
  people: 1,
  minimap: true, // the small map in the corner; kept here, apart from the saved walk
});

const RULES = {
  quality: (v) => ['high', 'medium', 'low'].includes(v),
  fov: (v) => v >= 45 && v <= 85,
  sensitivity: (v) => v >= 0.2 && v <= 4,
  invert: (v) => typeof v === 'boolean',
  mouse: (v) => v === 'capture' || v === 'drag',
  bob: (v) => v >= 0 && v <= 1,
  traffic: (v) => v >= 0 && v <= 1.5,
  people: (v) => v >= 0 && v <= 1.5,
  minimap: (v) => typeof v === 'boolean',
};

/** @param {unknown} saved @returns {typeof DEFAULTS} */
export function validSettings(saved) {
  const from = Object(saved);
  return Object.fromEntries(Object.entries(DEFAULTS).map(([key, normal]) => [key, typeof from[key] === typeof normal && RULES[key](from[key]) ? from[key] : normal]));
}

/** Small named JSON values. Works without storage too: then nothing survives the session. */
export class Store {
  /** @param {Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null} storage */
  constructor(storage, prefix = 'puri-walkable:') {
    this.storage = storage;
    this.prefix = prefix;
  }

  read(name) {
    try {
      return JSON.parse(this.storage?.getItem(this.prefix + name) ?? 'null');
    } catch {
      return null;
    }
  }

  write(name, value) {
    try {
      this.storage?.setItem(this.prefix + name, JSON.stringify(value));
      return true;
    } catch {
      return false; // full or forbidden: the walk goes on without it
    }
  }

  forget(name) {
    try {
      this.storage?.removeItem(this.prefix + name);
    } catch {
      // nothing to forget then
    }
  }
}
