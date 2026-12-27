// The moving sea as a pure function of place and time: swell that shoals, steepens, breaks as the depth limits it, and runs
// up and down the sand. MODELLED: a fair-weather sea tuned to published ranges, not a forecast or a record of any day.
//
// The water level used for wading (collision) stays the constant SEA.level; waves are visual and never push the walker.

import { SEA } from './params.js';
import { beachProfile } from './terrain.js';
import { noise2, smoothstep } from './noise.js';

const G = 9.81;
/** Metres between two entries of the tables. */
export const DX = 0.5;
export const SHARPEST = 4;
const TAU = Math.PI * 2;

/** Mean over one period of ((1 + cos) / 2) ** p for p = 1 .. SHARPEST, so that waves do not raise the mean level. */
const MEANS = Array.from({ length: 31 }, (_, i) => {
  const p = 1 + (i / 30) * (SHARPEST - 1);
  let sum = 0;
  for (let k = 0; k < 256; k++) sum += (0.5 + 0.5 * Math.cos((k / 256) * TAU)) ** p;
  return sum / 256;
});

export class Surf {
  constructor({ level = SEA.level, waveHeight = SEA.waveHeight, period = SEA.period, seed = 1 } = {}) {
    this.level = level;
    this.period = period;
    this.seed = seed;
    // Tables by distance offshore of the mapped coastline (x = -s).
    const count = Math.ceil(SEA.nearLimit / DX) + 2;
    this.height = new Float32Array(count); // wave height there
    this.delay = new Float32Array(count); // periods a crest needs from there to the shore
    this.depth = new Float32Array(count);
    this.sharp = new Float32Array(count);
    let delay = 0;
    let broken = 0;
    for (let i = 0; i < count; i++) {
      const depth = level - SEA.level - beachProfile(-i * DX);
      this.depth[i] = depth;
      // Shallow-water speed, limited by the deep-water speed of this period; a floor keeps the table finite on dry sand.
      const speed = Math.min(Math.sqrt(G * Math.max(0.12, depth)), (G * period) / TAU);
      delay += DX / speed / period;
      this.delay[i] = delay;
      const shoaled = waveHeight * Math.min(1.6, Math.max(1, (4 / Math.max(0.2, depth)) ** 0.25));
      const limit = SEA.breakerIndex * Math.max(0, depth);
      const out = 1 - smoothstep(SEA.nearLimit * 0.6, SEA.nearLimit * 0.97, i * DX); // calm where the static sheet begins
      this.height[i] = Math.min(shoaled, limit) * out;
      if (shoaled > limit) broken = i * DX;
      this.sharp[i] = 1 - smoothstep(0.8, 4, depth);
    }
    /** Distances offshore of the mapped coastline: where waves break, and where the still water meets the sand. */
    this.breakAt = broken;
    this.waterlineAt = this.depth.findIndex((d) => d > 0) * DX;
  }

  /**
   * The tables as an image for the GPU, 4 floats per pixel. Row 0: height, delay, depth, sharpness every STEP metres offshore.
   * Row 1: mean of the crest shape for 31 powers from 1 to SHARPEST.
   */
  image() {
    const width = this.height.length;
    const data = new Float32Array(width * 2 * 4);
    for (let i = 0; i < width; i++) data.set([this.height[i], this.delay[i], this.depth[i], this.sharp[i]], i * 4);
    MEANS.forEach((mean, i) => { data[(width + i) * 4] = mean; });
    return { width, height: 2, data };
  }

  /** @returns {{y: number, foam: number}} water surface height and foam cover 0..1; fills and returns `out` */
  at(x, along, t, out = {}, shift = this.shift(along), withFoam = true) {
    const u = Math.max(0, Math.min(this.height.length - 1.001, x / DX));
    const i = Math.floor(u);
    const f = u - i;
    const mix = (table) => table[i] + (table[i + 1] - table[i]) * f;
    const depth = x < 0 ? this.level - SEA.level - beachProfile(-x) : mix(this.depth);
    const cycles = t / this.period + mix(this.delay) + shift;
    const sharp = mix(this.sharp);
    // Lean the crest towards the beach: the front (seen first at a fixed point) rises faster than the back falls.
    const theta = cycles * TAU;
    const phase = theta + 0.45 * sharp * Math.cos(theta);
    const crest = 0.5 + 0.5 * Math.cos(phase);
    const power = 1 + sharp * (SHARPEST - 1);
    const height = mix(this.height) * (0.72 + 0.4 * noise2(cycles * 0.8, along / 70, this.seed));
    const wave = height * (crest ** power - MEANS[Math.round(((power - 1) / (SHARPEST - 1)) * 30)]);
    // Close to the sand the wave turns into a sheet of water that runs up fast and drains slowly. Its level is the same
    // across the zone, so the visible edge is simply where that level cuts the beach.
    const sheet = 1 - smoothstep(0.05, 0.6, depth);
    const y = this.level + (1 - sheet) * wave + (sheet > 0 ? sheet * this.swash(along, t, shift) : 0);
    out.y = y;
    out.foam = 0;
    if (!withFoam || x > this.breakAt + 2) return out;
    const since = cycles - Math.floor(cycles); // 0 at the crest, then growing until the next one
    const breaking = 1 - smoothstep(this.breakAt - 4, this.breakAt + 2, x);
    const lace = noise2(x / 1.7, along / 2.3 + cycles, this.seed + 7);
    const trail = Math.exp(-3.2 * since) * (0.55 + 0.9 * lace) + 0.35 * smoothstep(0.6, 0.9, lace);
    const film = depth < 0.6 ? 1 - smoothstep(0.02, 0.09, y - (this.level - depth)) : 0;
    out.foam = Math.max(0, Math.min(1, Math.max(breaking * trail, film * (0.6 + 0.4 * lace))));
    return out;
  }

  /** Height of the swash above the still water level at a place along the beach. */
  swash(along, t, shift = this.shift(along)) {
    const k = Math.round(this.waterlineAt / DX);
    const cycles = t / this.period + this.delay[k] + shift;
    const p = cycles - Math.floor(cycles);
    const run = p < 0.32 ? Math.sin((p / 0.32) * (Math.PI / 2)) : Math.cos(((p - 0.32) / 0.68) * (Math.PI / 2)) ** 1.4;
    const size = 0.6 + 0.4 * noise2(along / 35, t / (this.period * 2.7), this.seed + 3);
    return SEA.swashLow + (SEA.swashHigh - SEA.swashLow) * run * size;
  }

  /** Crests are neither straight nor exactly parallel to the beach. In periods. */
  shift(along) {
    return along / 900 + 0.45 * noise2(along / 55, 0, this.seed + 1);
  }
}
