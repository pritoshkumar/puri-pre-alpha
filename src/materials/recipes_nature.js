// Trees, foliage cards and water.
//
// Foliage textures are endless twigs: each column of the tile holds one that runs along +v at a fixed u, with leaves to both
// sides, so a card may use any length of it. The strip next to the twig is solid, therefore single leaves modelled as
// geometry can simply stay close to it. Colour is near neutral; the vertex tint makes it green.

import { Rng } from '../shared/rng.js';
import { blade, leaf } from './draw.js';
import { blur, cells, clamp01, fbm, grain, perId, smooth, warp } from './fields.js';
import { rgb } from './surface.js';

const TAU = Math.PI * 2;
const LEAF = 0.6; // roughness: old, dusty leaves have little gloss, and smoother ones would mirror the sun white when it stands behind a crown

/** Where the twigs are: u of the middle, how far leaves reach, and how far the solid strip reaches; metres. */
export const CARDS = Object.freeze({
  leaf: Object.freeze({ broad: Object.freeze({ u: 0, half: 0.5, solid: 0.02 }), compound: Object.freeze({ u: 1, half: 0.48, solid: 0.01 }) }),
  frond: Object.freeze({ palm: Object.freeze({ u: 0, half: 0.66, solid: 0.013 }), needles: Object.freeze({ u: 1, half: 0.33, solid: 0.008 }) }),
});

/** A chain of overlapping leaves along the twig itself: closes the strip around u. */
function spine(s, u, every, length, ratio, tint, vein, rng) {
  const M = 1 / s.du;
  const total = Math.round(s.V / every);
  for (let k = 0; k < total; k++) {
    const v = (k / total) * s.V;
    leaf(s, (u + rng.range(-0.004, 0.004)) * M, v * M, Math.PI / 2 + (k % 2 ? 1 : -1) * rng.range(0.02, 0.22), length * M, length * ratio * M, { z: 0.024 + 0.0004 * (k % 3), color: tint(0.95 + rng.range(-0.1, 0.05)), vein, tip: 0.4, rough: LEAF });
  }
  blade(s, u * M, -0.01 * M, u * M, (s.V + 0.01) * M, 0.0025 * M, 0.0025 * M, 0.021, 0.021, vein, { cover: true });
}

/** Give transparent samples the colour of nearby leaves, so that filtering at the edges does not bring in a dark fringe. */
function bleed(s, fallback) {
  const { n, count, alpha } = s;
  const weight = blur(alpha, n, Math.max(2, n >> 6), 2);
  for (const [channel, base] of [[s.r, fallback[0]], [s.g, fallback[1]], [s.b, fallback[2]]]) {
    const masked = new Float32Array(count);
    for (let i = 0; i < count; i++) masked[i] = channel[i] * alpha[i];
    const spread = blur(masked, n, Math.max(2, n >> 6), 2);
    for (let i = 0; i < count; i++) {
      const near = weight[i] > 0.02 ? spread[i] / weight[i] : base;
      channel[i] = near + (channel[i] - near) * alpha[i];
    }
  }
}

export const natureRecipes = {
  /** Fissured bark: long plates separated by dark cracks, dust and lichen on the plates. u runs around the trunk. */
  bark(s) {
    const { n, count, U, V, height, rough } = s;
    const c = cells(n, 15, 5, U, V * 0.2, 'bark/plates', 0.95); // squeezed, so that plates come out tall
    const wx = fbm(n, 9, 5, 4, 'bark/wx', 0.6);
    const wy = fbm(n, 9, 5, 4, 'bark/wy', 0.6);
    const edge = warp(c.edge, n, wx, wy, s.px(0.045));
    const plate = perId(c.count, 'bark/plate');
    const fibre = fbm(n, 60, 9, 4, 'bark/fibre', 0.65);
    const cross = fbm(n, 14, 40, 3, 'bark/cross', 0.6);
    const lichen = fbm(n, 5, 5, 6, 'bark/lichen', 0.62);
    const speck = grain(n, 'bark/speck');
    const body = rgb(0x7d6b57);
    const dark = rgb(0x32271d);
    const ash = rgb(0xa1968a);
    const green = rgb(0x7f8464);
    for (let i = 0; i < count; i++) {
      const e = edge[i];
      const top = smooth(0.0015, 0.016, e + 0.004 * fibre[i]);
      s.set(i, body, 0.8 + 0.3 * plate[c.id[i]] + 0.25 * fibre[i] + 0.08 * speck[i]);
      s.mix(i, ash, 0.35 * smooth(-0.1, 0.5, lichen[i]) * top);
      s.mix(i, green, 0.4 * smooth(0.3, 0.55, lichen[i]) * top);
      s.mix(i, dark, (1 - top) * 0.85);
      height[i] = top * 0.011 * (0.7 + 0.5 * plate[c.id[i]]) + fibre[i] * 0.0022 + cross[i] * 0.0016 * top + speck[i] * 0.0003;
      rough[i] = 0.94;
    }
    return { occlusion: 1 };
  },

  /** Endless twigs along +v: large simple leaves around u = 0, compound (neem-like) leaves around u = 1. Near neutral. */
  leaf(s) {
    const { n, count } = s;
    s.alpha = new Float32Array(count);
    s.height.fill(-1);
    const tones = [0xd9dccb, 0xc6ccb4, 0xe3e3d2, 0xb7bfa6, 0xcfd0b8].map(rgb);
    const young = rgb(0xe6d9b4);
    const vein = rgb(0xe4e4cf);
    const twig = rgb(0xb39f86);
    const rng = new Rng('foliage');
    const M = 1 / s.du; // samples per metre, the same both ways
    const UP = Math.PI / 2;
    const tint = (light) => {
      const c = rng.chance(0.06) ? young : rng.pick(tones);
      return [c[0] * light, c[1] * light, c[2] * light];
    };
    const put = (u, v, a, length, ratio, z) => leaf(s, u * M, v * M, a, length * M, length * ratio * M, { z, lift: rng.range(-0.01, 0.008), color: tint(0.62 + 16 * z + rng.range(-0.1, 0.12)), vein, tip: 0.41, curl: rng.range(-0.15, 0.15), rough: LEAF });
    const line = (u0, v0, u1, v1, w, z) => blade(s, u0 * M, v0 * M, u1 * M, v1 * M, w * M, w * 0.8 * M, z, z, twig, { cover: true, rough: 0.8 });

    // Simple leaves, 7 to 13 cm, on side twigs that reach half a metre out.
    for (let k = 0; k < 38; k++) {
      const v0 = (k / 38) * s.V + rng.range(-0.015, 0.015);
      const side = k % 2 === 0 ? 1 : -1;
      const a = UP - side * rng.range(0.75, 1.1);
      const length = rng.range(0.32, 0.43);
      let [u, v, b] = [0, v0, a];
      const steps = 9;
      for (let j = 1; j <= steps; j++) {
        const [nu, nv] = [u + (Math.cos(b) * length) / steps, v + (Math.sin(b) * length) / steps];
        line(u, v, nu, nv, 0.0022 * (1.2 - j / steps), 0.004);
        const l = rng.range(0.085, 0.135) * (1 - 0.25 * (j / steps));
        put(nu, nv, b + (j % 2 ? 1 : -1) * rng.range(0.45, 1.15), l, rng.range(0.4, 0.5), rng.range(0.004, 0.02));
        if (rng.chance(0.8)) put(nu, nv, b + rng.range(-1.3, 1.3), l * 0.9, 0.46, rng.range(0.002, 0.012));
        [u, v] = [nu, nv];
        b += rng.range(-0.12, 0.12) + side * 0.02;
      }
      put(u, v, b, 0.1, 0.45, 0.02);
    }
    // Compound leaves, 20 to 28 cm, leaflets in pairs.
    for (let k = 0; k < 92; k++) {
      const v0 = (k / 92) * s.V + rng.range(-0.01, 0.01);
      const side = k % 2 === 0 ? 1 : -1;
      let b = UP - side * rng.range(0.55, 1.15);
      const z = rng.range(0.003, 0.02);
      const light = 0.64 + 15 * z + rng.range(-0.1, 0.1);
      let [u, v] = [1, v0];
      const pairs = 9;
      const step = rng.range(0.3, 0.42) / pairs;
      const droop = side * rng.range(-0.02, 0.07);
      for (let j = 0; j <= pairs; j++) {
        const [nu, nv] = [u + Math.cos(b) * step, v + Math.sin(b) * step];
        line(u, v, nu, nv, 0.0013, z);
        for (const w of j === pairs ? [0] : [-1, 1]) {
          const l = 0.062 * (1 - 0.35 * (j / pairs)) * rng.range(0.85, 1.1);
          leaf(s, nu * M, nv * M, b + w * rng.range(0.8, 1.1), l * M, l * 0.32 * M, { z: z + rng.range(0, 0.003), color: tint(light), vein, tip: 0.36, curl: -w * 0.25, rough: LEAF });
        }
        [u, v] = [nu, nv];
        b -= droop;
      }
    }
    spine(s, 0, 0.05, 0.105, 0.46, tint, vein, rng);
    spine(s, 1, 0.03, 0.06, 0.4, tint, vein, rng);
    for (let i = 0; i < count; i++) if (s.alpha[i] === 0) s.height[i] = 0;
    bleed(s, tones[0]);
    return { occlusion: 0.6, relief: 0.5 };
  },

  /** Endless fronds along +v: palm leaflets around u = 0, hanging needles (casuarina) around u = 1. Near neutral. */
  frond(s) {
    const { count } = s;
    s.alpha = new Float32Array(count);
    s.height.fill(-1);
    const rng = new Rng('fronds');
    const tones = [0xdadfc6, 0xc9d0b0, 0xe6e8d3, 0xb9c1a0].map(rgb);
    const dry = rgb(0xe2cda0);
    const rachis = rgb(0xe3dcb6);
    const needle = [0xd6dac8, 0xc3c8b2, 0xe2e2d2, 0xb3b79f, 0xd8cfb6].map(rgb);
    const shade = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
    const M = 1 / s.du;
    const UP = Math.PI / 2;
    // Palm: one leaflet per side every 24 mm, up to 0.66 m out, each folded along its middle and drooping at the tip.
    const each = Math.round(s.V / 0.024);
    for (let k = 0; k < each; k++) {
      for (const side of [-1, 1]) {
        if (rng.chance(0.04)) continue; // torn out by the wind
        const v0 = (k / each) * s.V + rng.range(-0.006, 0.006);
        const a = UP - side * rng.range(0.86, 1.04);
        const l = rng.range(0.7, 0.8);
        const color = rng.chance(0.05) ? dry : shade(rng.pick(tones), rng.range(0.66, 1.05));
        const z = 0.004 + rng.float() * 0.01;
        const [u1, v1] = [Math.cos(a) * l * 0.6, v0 + Math.sin(a) * l * 0.6];
        const b = a - side * rng.range(0.1, 0.35);
        const [u2, v2] = [u1 + Math.cos(b) * l * 0.4, v1 + Math.sin(b) * l * 0.4];
        blade(s, 0, v0 * M, u1 * M, v1 * M, 0.008 * M, 0.0125 * M, z, z, color, { thick: 0.004, rough: LEAF, cover: true, root: 0.75 });
        blade(s, u1 * M, v1 * M, u2 * M, v2 * M, 0.0125 * M, 0.001 * M, z, z - 0.003, color, { thick: 0.004, rough: LEAF, cover: true });
      }
    }
    blade(s, 0, -0.01 * M, 0, (s.V + 0.01) * M, 0.013 * M, 0.013 * M, 0.02, 0.02, rachis, { thick: 0.012, rough: 0.55, cover: true });
    // Needles: thin jointed twigs, bending down under their own weight.
    for (let k = 0; k < 1250; k++) {
      let [u, v] = [1 + rng.gaussian(0, 0.012), rng.float() * s.V];
      const side = rng.chance(0.5) ? 1 : -1;
      let b = UP - side * rng.range(0.1, 1.15);
      const l = rng.range(0.16, 0.36);
      const color = shade(rng.pick(needle), rng.range(0.62, 1.05));
      const z = 0.003 + 0.012 * rng.float();
      for (let m = 0; m < 4; m++) {
        const [nu, nv] = [u + (Math.cos(b) * l) / 4, v + (Math.sin(b) * l) / 4];
        blade(s, u * M, v * M, nu * M, nv * M, 0.0026 * M, 0.0022 * M, z, z, color, { thick: 0.002, cover: true, rough: 0.7 });
        [u, v] = [nu, nv];
        b -= side * rng.range(0.02, 0.22) * (m + 1) * 0.5;
      }
    }
    blade(s, 1 * M, -0.01 * M, 1 * M, (s.V + 0.01) * M, 0.008 * M, 0.008 * M, 0.018, 0.018, shade(needle[3], 0.8), { thick: 0.006, rough: 0.8, cover: true });
    for (let i = 0; i < count; i++) if (s.alpha[i] === 0) s.height[i] = 0;
    bleed(s, tones[0]);
    return { occlusion: 0.4, relief: 0.4 };
  },

  /** Still, green, slightly turbid tank water with a light breeze on it and a film of dust in places. */
  water_tank(s) {
    const { n, count, height, rough } = s;
    waves(s, 'tank', [[0.34, 0.0011], [0.21, 0.0009], [0.13, 0.0006], [0.075, 0.0003]], 9, null);
    // Scum gathers in thin streaks along the wind: long features across a sheared grid, which still repeats exactly.
    const streak = fbm(n, 2, 26, 4, 'tank/streak', 0.5);
    const some = fbm(n, 2, 2, 3, 'tank/some');
    const depth = fbm(n, 2, 2, 4, 'tank/depth');
    const calm = fbm(n, 2, 2, 3, 'tank/calm');
    const clear = rgb(0x3e4c36);
    const cloudy = rgb(0x4a583b);
    const scum = rgb(0x7d805a);
    for (let i = 0; i < count; i++) {
      const [x, y] = [i % n, Math.floor(i / n)];
      const f = smooth(0.34, 0.66, streak[((x + y) % n) * n + x]) * smooth(0.1, 0.45, some[i]);
      s.set(i, clear, 1 + 0.04 * depth[i]);
      s.mix(i, cloudy, 0.12 * smooth(-0.2, 0.6, depth[i]));
      s.mix(i, scum, 0.3 * f);
      height[i] *= (0.45 + 0.55 * smooth(-0.3, 0.4, calm[i])) * (1 - 0.7 * f);
      rough[i] = 0.06 + 0.22 * f;
    }
    return { occlusion: 0 };
  },

  /** Open Bay of Bengal close to the shore: short wind sea over swell travelling towards +v, traces of foam. */
  water_sea(s) {
    const { n, count, height, rough } = s;
    waves(s, 'sea', [[3.4, 0.055], [2.1, 0.036], [1.2, 0.019], [0.7, 0.0095], [0.4, 0.0046], [0.22, 0.0021]], 8, Math.PI / 2);
    const turbid = fbm(n, 2, 2, 4, 'sea/turbid', 0.55);
    const lace = cells(n, 15, 15, s.U, s.V, 'sea/lace', 0.95);
    const wx = fbm(n, 12, 12, 4, 'sea/wx', 0.6);
    const wy = fbm(n, 12, 12, 4, 'sea/wy', 0.6);
    const net = warp(lace.edge, n, wx, wy, s.px(0.22));
    const patch = fbm(n, 3, 3, 4, 'sea/patch', 0.55);
    const blue = rgb(0x376f7c);
    const green = rgb(0x4f8480);
    const foam = rgb(0xe6ece8);
    for (let i = 0; i < count; i++) {
      s.set(i, blue, 1 + 1.6 * height[i]);
      s.mix(i, green, 0.6 * smooth(-0.3, 0.6, turbid[i]) + 0.25 * clamp01(height[i] * 6));
      const f = smooth(0.05, 0.6, patch[i]) * smooth(0.16, 0.0, net[i] + 0.05 * wy[i]) ** 2 * smooth(-0.35, 0.3, wx[i] + wy[i]);
      s.mix(i, foam, f * 0.2);
      height[i] += f * 0.004;
      rough[i] = 0.09 + 0.35 * f;
    }
    return { occlusion: 0 };
  },
};

/**
 * Sum of sine waves with whole numbers of periods per tile. bands: [wavelength, amplitude] in metres; heading in radians
 * (null = from all sides). Crests are sharpened a little.
 */
function waves(s, seed, bands, perBand, heading) {
  const { n, U, V, height } = s;
  const rng = new Rng(seed, 'waves');
  for (const [length, amplitude] of bands) {
    for (let k = 0; k < perBand; k++) {
      const a = heading === null ? rng.float() * TAU : heading + rng.gaussian(0, 0.55);
      const l = length * rng.range(0.8, 1.25);
      const ku = Math.round((Math.cos(a) * U) / l);
      const kv = Math.round((Math.sin(a) * V) / l);
      if (ku === 0 && kv === 0) continue;
      if (Math.max(Math.abs(ku), Math.abs(kv)) > n / 4) continue;
      const phase = rng.float() * TAU;
      const amp = (amplitude / Math.sqrt(perBand)) * rng.range(0.6, 1.4);
      // cos(a + b) from two tables: no trigonometry in the inner loop.
      const cu = new Float32Array(n);
      const su = new Float32Array(n);
      for (let x = 0; x < n; x++) {
        const t = (TAU * ku * (x + 0.5)) / n + phase;
        cu[x] = Math.cos(t);
        su[x] = Math.sin(t);
      }
      for (let y = 0, i = 0; y < n; y++) {
        const t = (TAU * kv * (y + 0.5)) / n;
        const c = Math.cos(t);
        const d = Math.sin(t);
        for (let x = 0; x < n; x++, i++) {
          const w = cu[x] * c - su[x] * d;
          height[i] += amp * (w + 0.22 * w * w);
        }
      }
    }
  }
}
