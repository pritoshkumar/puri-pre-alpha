// Keyboard and mouse. Turns events into what the player wants during a frame, and into commands. Knows nothing about the town.
//
// Two ways to look around with the mouse. "capture": the pointer is locked. "drag": hold a button and move; this one also
// works over a remote desktop, where a locked pointer often jumps. The arrow keys turn without any mouse.

/** While a key is down: which wish it feeds, and with which sign. */
const HELD = Object.freeze({
  KeyW: ['forward', 1], ArrowUp: ['forward', 1], KeyS: ['forward', -1], ArrowDown: ['forward', -1],
  KeyA: ['strafe', -1], KeyD: ['strafe', 1],
  ArrowLeft: ['turn', 1], ArrowRight: ['turn', -1], PageUp: ['tilt', 1], PageDown: ['tilt', -1],
});
/** Once per press. */
const COMMANDS = Object.freeze({ KeyE: 'use', Enter: 'use', KeyM: 'map', Escape: 'menu', KeyP: 'perf', KeyQ: 'auto', KeyI: 'what', KeyN: 'minimap', KeyH: 'help' });

/** Everything the keys do, in words, for the list of keys. */
export const KEYS = Object.freeze([
  ['W A S D', 'walk; pushed on against a plinth or low wall: climb it; on a two-wheeler: ride, brake and steer'],
  ['↑ ↓ ← →', 'the same without a mouse; ← → turn'],
  ['Shift', 'run'],
  ['Q', 'keep walking without holding a key'],
  ['Mouse', 'look around'],
  ['E or Enter', 'get into or on a vehicle beside you, ask the driver to stop, get out or off'],
  ['I', 'what is this? Says what about the thing in the middle is real, and reads the boards of shops'],
  ['M', 'full city map and directions'],
  ['N', 'small map in the corner on or off'],
  ['H', 'these keys during the walk'],
  ['P', 'frame times'],
  ['Esc', 'menu'],
]);

const TURN_SPEED = 1.7; // radians per second with the arrow keys
const TILT_SPEED = 0.9;
const EASE = 0.12; // seconds until a held key turns at full speed
const PER_PIXEL = 0.0022; // radians
/** A single event that moves farther than this is a jump of the pointer, not a hand. */
const JUMP = 350;
const JUMPS = 4; // so many within a short time and the way of using the mouse is in question
const JUMP_TIME = 3000; // milliseconds

export class Input {
  /**
   * @param {object} o
   * @param {any} o.canvas  receives the pointer
   * @param {any} o.window  receives the keys
   * @param {any} o.document tells whether the pointer is locked
   * @param {(command: string) => void} o.onCommand use, map, menu, perf, what, minimap, help
   * @param {() => void} [o.onJumps] the locked pointer jumps about
   */
  constructor({ canvas, window, document, onCommand, onJumps = () => {} }) {
    Object.assign(this, { canvas, document, onCommand, onJumps });
    /** Off while a menu is open: keys belong to the menu then. */
    this.active = false;
    this.mouse = 'capture';
    this.sensitivity = 1;
    this.invert = false;
    /** Walking on by itself. */
    this.auto = false;
    /** @type {Set<string>} */
    this.down = new Set();
    // While the full map is open, remember physical movement keys until their real keyup.
    this.mapSuspended = false;
    this.mapHeld = new Set();
    this.turn = 0;
    this.tilt = 0;
    this.pressed = 0; // seconds a turning key has been held
    this.dragging = false;
    this.exitingLock = false;
    this.jumps = [];

    window.addEventListener('keydown', (e) => this.#key(e));
    window.addEventListener('keyup', (e) => { this.down.delete(e.code); this.mapHeld.delete(e.code); });
    window.addEventListener('blur', () => { this.release(); this.mapHeld.clear(); });
    canvas.addEventListener('pointerdown', (e) => this.#press(e));
    canvas.addEventListener('pointermove', (e) => this.#move(e));
    for (const name of ['pointerup', 'pointercancel']) canvas.addEventListener(name, () => { this.dragging = false; });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('pointerlockchange', () => {
      // The browser gives the pointer back on Escape and does not report that key.
      // A menu-triggered exit is asynchronous. A quick resume must not mistake that pending exit for a new Escape.
      if (this.exitingLock && !this.locked) { this.exitingLock=false; return; }
      // If an older request finishes after the view was paused, release only this canvas' lock.
      if (this.locked && !this.active) {this.exitingLock=true; this.document.exitPointerLock(); return;}
      if (!this.locked && this.active && this.mouse === 'capture') this.onCommand('menu');
    });
  }

  get locked() {
    return this.document.pointerLockElement === this.canvas;
  }

  /** Begin to listen. Must be called from a click or key, otherwise the browser refuses to lock the pointer. */
  async start() {
    this.release();
    this.active = true;
    this.mapSuspended = false;
    this.canvas.focus?.();
    if (this.mouse !== 'capture') return true;
    // No new lock request while an earlier exit event is pending; the normal click-to-look recovery remains available.
    if (this.exitingLock) return false;
    if (this.locked) return true;
    try {
      await this.canvas.requestPointerLock();
      return true;
    } catch {
      return false; // refused: the arrow keys and dragging still work
    }
  }

  stop({ map = false } = {}) {
    if (map) {
      this.mapSuspended = true;
      for (const code of this.down) this.mapHeld.add(code);
    }
    this.active = false;
    this.release();
    if (this.locked && !this.exitingLock) {this.exitingLock=true;this.document.exitPointerLock();}
  }

  /** Let go of everything that is held. */
  release() {
    this.down.clear();
    this.dragging = false;
    this.auto = false;
    this.turn = this.tilt = this.pressed = 0;
  }

  #key(event) {
    const { code, repeat, ctrlKey, altKey, metaKey } = event;
    const movement = code in HELD || code.startsWith('Shift') || code === 'Space';
    if (this.mapSuspended && movement) this.mapHeld.add(code);
    if (!this.active || ctrlKey || altKey || metaKey) return; // shortcuts of the browser stay what they are
    const command = COMMANDS[code];
    if (command === undefined && !(code in HELD) && !code.startsWith('Shift') && code !== 'Space') return;
    event.preventDefault(); // no scrolling, no search box
    if (repeat || this.mapHeld.has(code)) return;
    if (command === 'auto') this.auto = !this.auto;
    else if (command !== undefined) this.onCommand(command);
    else {
      this.down.add(code);
      if (HELD[code]?.[0] === 'forward') this.auto = false;
    }
  }

  #press(event) {
    if (!this.active || this.locked) return;
    // Where the browser refuses to lock the pointer, holding the button down still turns the picture.
    if (this.mouse === 'capture') this.start();
    this.dragging = true;
    try {
      this.canvas.setPointerCapture?.(event.pointerId);
    } catch (error) {
      if (error?.name !== 'InvalidStateError') throw error;
      this.dragging = false; // Pointer lock may have ended this pointer before capture.
    }
  }

  #move({ movementX = 0, movementY = 0, timeStamp = 0 }) {
    if (!this.active || this.exitingLock || !(this.locked || this.dragging)) return;
    if (Math.abs(movementX) > JUMP || Math.abs(movementY) > JUMP) {
      this.jumps = [...this.jumps.filter((t) => timeStamp - t < JUMP_TIME), timeStamp];
      if (this.jumps.length === JUMPS) this.onJumps();
      return;
    }
    // Dragging moves the picture, as on a map; a locked pointer moves the eyes.
    const way = this.dragging && !this.locked ? 1 : -1;
    const k = PER_PIXEL * this.sensitivity * way;
    this.turn += movementX * k;
    this.tilt += movementY * k * (this.invert ? -1 : 1);
  }

  /**
   * What the player wants during the coming frame.
   * @param {number} dt @param {{driving?: boolean}} [how] driving: ← and → steer instead of turning the head
   * @returns {import('../sim/simulation.js').Input}
   */
  read(dt, { driving = false } = {}) {
    const wish = { forward: 0, strafe: 0, turn: 0, tilt: 0 };
    for (const code of this.down) {
      const [axis, sign] = HELD[code] ?? [];
      if (axis === 'turn' && driving) wish.strafe -= sign;
      else if (axis) wish[axis] += sign;
    }
    for (const axis of Object.keys(wish)) wish[axis] = Math.sign(wish[axis]);
    if (this.auto && wish.forward === 0) wish.forward = 1;
    this.pressed = wish.turn || wish.tilt ? this.pressed + dt : 0;
    const speed = dt * Math.min(1, this.pressed / EASE);
    const out = {
      forward: wish.forward,
      strafe: wish.strafe,
      run: this.down.has('ShiftLeft') || this.down.has('ShiftRight'),
      turn: this.turn + wish.turn * TURN_SPEED * speed,
      tilt: this.tilt + wish.tilt * TILT_SPEED * speed,
    };
    this.turn = this.tilt = 0;
    return out;
  }
}
