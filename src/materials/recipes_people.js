// What people wear and are made of. All near white: the vertex tint is the complexion, the colour of the hair, the dye.
//
// These tiles are small, a hand to a foot wide, and repeat many times over one figure. So nothing in them may stand out:
// no patch, stain or single thread that would come back at every repeat.

import { cells, clamp01, fbm, noise, perId, smooth, warp } from './fields.js';
import { rgb } from './surface.js';

/** Threads per tile of cotton. Four samples each at 512, so that the smaller mip levels average whole threads to one tone. */
const THREADS = 128;

export const peopleRecipes = {
  /** A net of furrows about 2 mm wide with pores in it. The reflectance stays within some 4 %. */
  skin(s) {
    const { n, count, U, V, height, rough } = s;
    const net = cells(n, 116, 116, U, V, 'skin/net', 0.9);
    const pore = perId(net.count, 'skin/pore');
    const soft = fbm(n, 5, 5, 3, 'skin/soft', 0.5);
    const warm = fbm(n, 7, 7, 3, 'skin/warm', 0.5);
    const fine = fbm(n, 64, 64, 2, 'skin/fine', 0.5);
    for (let i = 0; i < count; i++) {
      const furrow = 1 - smooth(0, 0.0007, net.edge[i]);
      const hole = pore[net.id[i]] > 0.55 ? 1 - smooth(0.0002, 0.0008, net.f1[i]) : 0;
      const k = 1 + 0.006 * soft[i] + 0.004 * fine[i] - 0.008 * furrow - 0.009 * hole;
      const w = 0.003 * warm[i];
      s.r[i] = k * (1 + w);
      s.g[i] = k * (1 - w);
      s.b[i] = k * (1 - w);
      height[i] = -0.00003 * furrow - 0.00004 * hole + 0.00001 * fine[i];
      rough[i] = 0.5 + 0.035 * soft[i] + 0.025 * fine[i] + 0.03 * furrow - 0.01;
    }
    return { occlusion: 0.3 };
  },

  /** Strands along v that sway a little and lie over each other in locks. */
  hair(s) {
    const { n, count, height, rough } = s;
    const sway = fbm(n, 2, 2, 2, 'hair/sway', 0.4);
    const none = new Float32Array(count);
    const strands = (cu, cv, seed) => warp(noise(n, cu, cv, `hair/${seed}`), n, sway, none, s.px(0.0016));
    const locks = strands(9, 1, 'locks');
    const wisps = strands(26, 2, 'wisps');
    const threads = strands(64, 2, 'threads');
    const hairs = strands(150, 3, 'hairs');
    for (let i = 0; i < count; i++) {
      const fine = 0.55 * threads[i] + 0.45 * hairs[i];
      const k = 1 + 0.12 * locks[i] + 0.16 * wisps[i] + 0.2 * fine;
      s.r[i] = k;
      s.g[i] = k;
      s.b[i] = k;
      height[i] = 0.0013 * locks[i] + 0.0005 * wisps[i] + 0.00018 * threads[i] + 0.00008 * hairs[i];
      rough[i] = 0.75 + 0.17 * clamp01(0.5 - 0.5 * fine - 0.25 * wisps[i]); // smoother hair shines grey in the sun
    }
    return { occlusion: 0.8 };
  },

  /** Plain weave of 1 mm threads. What creases there are show in the light only, not in the colour. */
  cotton(s) {
    const { n, height, rough } = s;
    const slubU = noise(n, 6, THREADS, 'cotton/slub-u');
    const slubV = noise(n, THREADS, 6, 'cotton/slub-v');
    const crease = fbm(n, 2, 2, 2, 'cotton/crease', 0.35);
    const nap = fbm(n, 32, 32, 3, 'cotton/nap', 0.6);
    const cloth = rgb(0xf3f2ef);
    for (let y = 0, i = 0; y < n; y++) {
      const b = ((y + 0.5) / n) * THREADS;
      const row = Math.floor(b);
      const across = Math.sin((b - row) * Math.PI);
      for (let x = 0; x < n; x++, i++) {
        const a = ((x + 0.5) / n) * THREADS;
        const column = Math.floor(a);
        const along = Math.sin((a - column) * Math.PI);
        const weft = (row + column) % 2 === 0; // on top here
        const thread = weft ? across * (0.6 + 0.4 * along) : along * (0.6 + 0.4 * across);
        const slub = weft ? slubU[i] : slubV[i];
        height[i] = 0.00009 * thread * (1 + 0.25 * slub) + 0.0004 * crease[i];
        s.set(i, cloth, 0.9 + 0.1 * thread + 0.014 * slub + 0.01 * nap[i]);
        rough[i] = 0.9 + 0.03 * nap[i] - 0.02 * (thread - 0.5);
      }
    }
    return { occlusion: 0.5 };
  },
};
