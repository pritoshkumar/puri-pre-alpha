// A texture under construction: height in metres, linear reflectance, roughness, metalness, coverage. `finish()` derives
// the normal map and the occlusion from the same height field and packs everything into bytes.
//
// Map conventions (also in index.js, for whoever uploads the arrays):
//   * column = +u, row = +v, row 0 is v = 0 (upload with flipY = false)
//   * normal.xy are the slopes along +u and +v: green up = +Y = OpenGL convention
//   * orm = occlusion, roughness, metalness in R, G, B

import { blur, clamp01 } from './fields.js';

const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toSrgb = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);

/** 0xRRGGBB (sRGB) -> linear reflectance triple. */
export const rgb = (hex) => [toLinear(((hex >> 16) & 255) / 255), toLinear(((hex >> 8) & 255) / 255), toLinear((hex & 255) / 255)];

const STEPS = 4096;
const ENCODE = Uint8ClampedArray.from({ length: STEPS + 1 }, (_, i) => Math.round(255 * toSrgb(i / STEPS)));
/** Natural surfaces reflect between about 2 and 85 % of the light; nothing here is allowed to leave that range. */
const ALBEDO_MIN = 0.02;
const ALBEDO_MAX = 0.85;
const encode = (x) => ENCODE[(Math.min(ALBEDO_MAX, Math.max(ALBEDO_MIN, x)) * STEPS + 0.5) | 0];

export class Surface {
  /**
   * @param {number} n samples per side, a power of two
   * @param {[number, number]} repeat metres covered by one tile along u and v
   */
  constructor(n, [U, V]) {
    if (n < 16 || (n & (n - 1)) !== 0) throw new Error(`Texture size ${n} is not a power of two >= 16`);
    this.n = n;
    this.U = U;
    this.V = V;
    /** metres per sample */
    this.du = U / n;
    this.dv = V / n;
    const count = n * n;
    this.count = count;
    this.height = new Float32Array(count);
    this.r = new Float32Array(count);
    this.g = new Float32Array(count);
    this.b = new Float32Array(count);
    this.rough = new Float32Array(count).fill(0.9);
    /** @type {Float32Array | null} */
    this.metal = null;
    /** @type {Float32Array | null} coverage 0..1 */
    this.alpha = null;
  }

  /** Samples per metre along u, for features whose size is given in metres. */
  px(metres) {
    return metres / this.du;
  }

  fill([r, g, b], rough) {
    this.r.fill(r);
    this.g.fill(g);
    this.b.fill(b);
    this.rough.fill(rough);
    return this;
  }

  set(i, c, k = 1) {
    this.r[i] = c[0] * k;
    this.g[i] = c[1] * k;
    this.b[i] = c[2] * k;
  }

  /** Blend towards a colour. */
  mix(i, c, t) {
    this.r[i] += (c[0] - this.r[i]) * t;
    this.g[i] += (c[1] - this.g[i]) * t;
    this.b[i] += (c[2] - this.b[i]) * t;
  }

  shade(i, k) {
    this.r[i] *= k;
    this.g[i] *= k;
    this.b[i] *= k;
  }

  /** Scale the reflectance so that its mean equals `target` (linear triple): keeps textures on the shared base colour. */
  level(target, strength = 1) {
    const { count, alpha } = this;
    for (const [channel, goal] of [[this.r, target[0]], [this.g, target[1]], [this.b, target[2]]]) {
      let sum = 0;
      let weight = 0;
      for (let i = 0; i < count; i++) {
        const w = alpha ? alpha[i] : 1;
        sum += channel[i] * w;
        weight += w;
      }
      const k = 1 + ((goal * weight) / (sum || 1) - 1) * strength;
      for (let i = 0; i < count; i++) channel[i] *= k;
    }
    return this;
  }

  /**
   * @param {{occlusion?: number, relief?: number}} [opts] occlusion scales the darkening of hollows; relief scales the
   *   slopes written to the normal map (1 = as built)
   * @returns {{albedo: Uint8ClampedArray, normal: Uint8Array, orm: Uint8Array}}
   */
  finish({ occlusion = 1, relief = 1 } = {}) {
    const { n, count, height: h, r, g, b, rough, metal, alpha } = this;
    const albedo = new Uint8ClampedArray(count * 4);
    const normal = new Uint8Array(count * 4);
    const orm = new Uint8Array(count * 4);
    const ao = occlusion > 0 ? this.occlusion(occlusion) : null;
    const ku = relief / (2 * this.du);
    const kv = relief / (2 * this.dv);
    for (let y = 0, i = 0; y < n; y++) {
      const up = ((y + 1) % n) * n;
      const down = ((y + n - 1) % n) * n;
      for (let x = 0; x < n; x++, i++) {
        const o = i * 4;
        const row = y * n;
        const sx = (h[row + (x === 0 ? n - 1 : x - 1)] - h[row + (x + 1 === n ? 0 : x + 1)]) * ku;
        const sy = (h[down + x] - h[up + x]) * kv;
        const l = 127.5 / Math.sqrt(sx * sx + sy * sy + 1);
        normal[o] = sx * l + 128;
        normal[o + 1] = sy * l + 128;
        normal[o + 2] = l + 128;
        normal[o + 3] = 255;
        albedo[o] = encode(r[i]);
        albedo[o + 1] = encode(g[i]);
        albedo[o + 2] = encode(b[i]);
        albedo[o + 3] = alpha ? alpha[i] * 255 : 255;
        orm[o] = ao ? ao[i] * 255 + 0.5 : 255;
        orm[o + 1] = clamp01(rough[i]) * 255 + 0.5;
        orm[o + 2] = metal ? clamp01(metal[i]) * 255 + 0.5 : 0;
        orm[o + 3] = 255;
      }
    }
    return { albedo, normal, orm };
  }

  /** Share of the sky seen from each sample, from how far it lies below its surroundings at four distances. */
  occlusion(strength = 1) {
    const { n, count, height: h } = this;
    const texel = Math.sqrt(this.du * this.dv);
    const open = new Float32Array(count);
    for (const [radius, weight] of [[1, 0.8], [3, 1], [8, 1], [20, 0.9]]) {
      const around = blur(h, n, radius, 2);
      const k = (weight * strength * 1.1) / ((radius + 0.5) * texel);
      for (let i = 0; i < count; i++) {
        const below = (around[i] - h[i]) * k;
        if (below > 0) open[i] += below > 1 ? 1 : below;
      }
    }
    for (let i = 0; i < count; i++) open[i] = Math.max(0.12, 1 / (1 + open[i] * 1.15));
    return open;
  }
}
