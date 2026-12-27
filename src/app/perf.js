// Frame times as they are, measured between the starts of successive frames, with what each frame itself cost: average, the
// slowest 1 % and single hitches. What a remote desktop makes of the picture is not in here: it has to be measured separately,
// and a log taken over a remote connection is no measurement of this computer.

const KEEP = 60 * 60 * 10; // about ten minutes at 60 Hz
const HITCH = 25; // milliseconds; slower frames are listed one by one
const LISTED = 200;
/** Parts of a frame whose time on the graphics card is kept, see renderer.js. */
const PARTS = ['shadows', 'corners', 'picture', 'window'];

const mean = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : NaN);
const round = (v, digits = 2) => (Number.isFinite(v) ? Number(v.toFixed(digits)) : null);

export class FrameLog {
  constructor(keep = KEEP) {
    this.keep = keep;
    /** By frame, in a ring: milliseconds until the next one began, own work, work of the graphics card, draw calls, triangles. */
    this.data = Object.fromEntries(['times', 'cpu', 'calls', 'triangles', 'gpu', ...PARTS].map((name) => [name, new Float32Array(keep)]));
    this.clear();
  }

  clear() {
    /** Frames that are complete. */
    this.count = 0;
    /** The frame under way: when it began and what is known of it. */
    this.open = null;
    /** @type {Array<{at: number, ms: number, cpu: number, note: string}>} seconds since the start; slow frames and what went on in them */
    this.hitches = [];
    this.started = null;
  }

  /** The clock stood still: a menu, a hidden tab. The gap is not a frame. */
  pause() {
    this.open = null;
  }

  /** A frame begins, and with that the one before it is over. @param {number} now milliseconds @returns {number} its number */
  frame(now) {
    this.started ??= now;
    const { open, data, keep } = this;
    if (open?.done) {
      const ms = now - open.now;
      const i = this.count % keep;
      data.times[i] = ms;
      data.cpu[i] = open.cpu;
      data.calls[i] = open.calls;
      data.triangles[i] = open.triangles;
      // The graphics card may still be at it; its answer comes with the number of the frame.
      for (const name of ['gpu', ...PARTS]) data[name][i] = open.gpu?.[name] ?? NaN;
      this.count++;
      if (ms > HITCH) {
        this.hitches.push({ at: round((open.now - this.started) / 1000), ms: round(ms, 1), cpu: round(open.cpu, 1), note: open.note });
        if (this.hitches.length > LISTED) this.hitches.sort((a, b) => b.ms - a.ms).length = LISTED / 2;
      }
    }
    this.open = { now, number: this.count, done: false, cpu: 0, calls: 0, triangles: 0, note: '', gpu: null };
    return this.count;
  }

  /** All work for the frame under way is done. @param {{cpu: number, calls?: number, triangles?: number, note?: string}} what */
  done(what) {
    if (this.open) Object.assign(this.open, what, { done: true });
  }

  /** What the graphics card needed for a frame, some frames later. @param {number} number of the frame @param {Record<string, number>} parts milliseconds */
  gpu(number, parts) {
    const gpu = { ...parts, gpu: Object.values(parts).reduce((s, v) => s + v, 0) };
    if (this.open?.number === number) this.open.gpu = gpu;
    else if (number < this.count && number >= this.count - this.keep) for (const [name, ms] of Object.entries(gpu)) if (this.data[name]) this.data[name][number % this.keep] = ms;
  }

  /** The newest `n` values, oldest first. */
  #newest(name, n) {
    return Float32Array.from({ length: n }, (_, i) => this.data[name][(this.count - n + i) % this.keep]);
  }

  /** @param {number} [last] only so many of the newest frames */
  summary(last = Infinity) {
    const n = Math.min(this.count, this.keep, last);
    if (!n) return null;
    const times = this.#newest('times', n).sort();
    const known = (name) => this.#newest(name, n).filter((v) => !Number.isNaN(v));
    const over = (ms) => times.reduce((s, v) => s + (v > ms ? 1 : 0), 0);
    const gpu = known('gpu').sort();
    return {
      frames: n,
      seconds: (mean(times) * n) / 1000,
      fps: 1000 / mean(times),
      low1: 1000 / mean(times.slice(Math.min(n - 1, Math.floor(n * 0.99)))),
      median: times[n >> 1],
      p99: times[Math.floor((n - 1) * 0.99)],
      worst: times[n - 1],
      cpu: mean(this.#newest('cpu', n)),
      cpuWorst: this.#newest('cpu', n).reduce((a, b) => Math.max(a, b), 0),
      gpu: gpu.length ? mean(gpu) : null,
      gpuP99: gpu.length ? gpu[Math.floor((gpu.length - 1) * 0.99)] : null,
      gpuParts: gpu.length ? Object.fromEntries(PARTS.map((name) => [name, mean(known(name))])) : null,
      calls: mean(this.#newest('calls', n)),
      triangles: mean(this.#newest('triangles', n)),
      over25: over(25),
      over33: over(33.4),
      over50: over(50),
    };
  }

  /** Everything a reviewer needs to judge a run, as plain data. @param {Record<string, any>} [about] computer, browser, settings, files */
  report(about = {}) {
    const n = Math.min(this.count, this.keep);
    const rounded = (o) => Object.fromEntries(Object.entries(o ?? {}).map(([key, v]) => [key, v && typeof v === 'object' ? rounded(v) : round(v)]));
    return {
      about,
      whole: rounded(this.summary()),
      lastMinute: rounded(this.summary(3600)),
      hitches: [...this.hitches].sort((a, b) => a.at - b.at),
      frameMs: Array.from(this.#newest('times', n), (v) => round(v)),
    };
  }
}
