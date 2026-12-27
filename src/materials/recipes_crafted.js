// Roofs, joinery, metal, cloth, goods. On walls and roofs +v points up (up the slope), so rain runs towards -v.

import { Rng } from '../shared/rng.js';
import { blade } from './draw.js';
import { blur, cells, clamp01, cracks, fbm, grain, lerp, noise, perId, smear, smooth, stroke, warp } from './fields.js';
import { masonry } from './layouts.js';
import { rgb } from './surface.js';

const TAU = Math.PI * 2;

/** Rust or dirt running down from points: list of [x, y, length, halfWidth, strength] in samples; returns 0..1. */
function drips(n, items, seed) {
  const field = new Float32Array(n * n);
  const rng = new Rng(seed, 'drips');
  for (const [x, y, length, half, strength] of items) {
    const reach = Math.ceil(half * 1.6 + 1);
    const lean = rng.range(-0.04, 0.04);
    const seedPhase = rng.float() * 40;
    for (let k = 0; k < length; k++) {
      const t = k / length;
      const w = half * (1 - 0.6 * t) * (0.8 + 0.3 * Math.sin(k * 0.09 + seedPhase));
      const cx = x + lean * k + Math.sin(k * 0.05 + seedPhase) * half * 0.35;
      const row = (((Math.floor(y - k) % n) + n) % n) * n;
      for (let a = -reach; a <= reach; a++) {
        const px = Math.floor(cx + a);
        const d = Math.abs(px + 0.5 - cx) / (w + 0.5);
        if (d >= 1) continue;
        const v = strength * (1 - t) ** 1.2 * (1 - d * d);
        const i = row + (((px % n) + n) % n);
        if (v > field[i]) field[i] = v;
      }
    }
  }
  return field;
}

/** Scratches: long, thin, nearly straight. */
function scratches(n, seed, count, length, width, heading = null) {
  const rng = new Rng(seed, 'scratches');
  const field = new Float32Array(n * n);
  for (let k = 0; k < count; k++) {
    const a = heading === null ? rng.float() * TAU : heading + rng.gaussian(0, 0.12);
    const l = rng.range(0.2, 1) * length * n;
    const [x, y] = [rng.float() * n, rng.float() * n];
    const bend = rng.range(-0.12, 0.12);
    stroke(field, n, [[x, y], [x + Math.cos(a) * l * 0.5, y + Math.sin(a) * l * 0.5], [x + Math.cos(a + bend) * l, y + Math.sin(a + bend) * l]], width, rng.range(0.3, 1));
  }
  return field;
}

/** Wood figure for planks running along v: distorted growth rings cut lengthwise, fine pores, a few knots. 0..1, 1 = late wood. */
function woodFigure(s, seed, planks) {
  const { n, count } = s;
  const drift = fbm(n, planks * 2, 1, 4, `${seed}/drift`, 0.5);
  const bend = fbm(n, planks * 3, 3, 3, `${seed}/bend`, 0.5);
  const fibre = noise(n, Math.min(n >> 1, 256), 7, `${seed}/fibre`);
  const pore = noise(n, Math.min(n >> 1, 200), 22, `${seed}/pore`);
  const offset = perId(planks, `${seed}/offset`, 0, 9);
  const steep = perId(planks, `${seed}/steep`, 0.6, 1.7);
  const heart = perId(planks, `${seed}/heart`, -0.35, 0.35);
  const rng = new Rng(seed, 'knots');
  const knots = Array.from({ length: planks }, (_, k) => (rng.chance(0.55) ? { plank: k, x: rng.range(-0.25, 0.25), y: rng.float() * s.V, r: rng.range(0.008, 0.016) } : null));
  const figure = new Float32Array(count);
  const knotty = new Float32Array(count);
  const w = s.U / planks;
  for (let y = 0, i = 0; y < n; y++) {
    const v = ((y + 0.5) / n) * s.V;
    for (let x = 0; x < n; x++, i++) {
      const u = ((x + 0.5) / n) * s.U;
      const p = Math.min(planks - 1, Math.floor(u / w));
      const lx = u / w - p - 0.5;
      let ring = Math.abs(lx - heart[p]) * 9 * steep[p] + drift[i] * 2.6 + bend[i] * 0.5 + offset[p];
      const knot = knots[p];
      if (knot) {
        const dx = (lx - knot.x) * w;
        let dy = v - knot.y;
        dy -= Math.round(dy / s.V) * s.V;
        const d = Math.sqrt(dx * dx + dy * dy * 0.45);
        ring += 5 * Math.exp(-d / (knot.r * 1.6));
        knotty[i] = smooth(knot.r * 1.1, knot.r * 0.6, d);
      }
      const f = ring - Math.floor(ring);
      figure[i] = clamp01(0.15 + 0.6 * f * f + 0.14 * fibre[i] + 0.12 * Math.max(0, pore[i]));
    }
  }
  return { figure, knotty, fibre };
}

export const craftedRecipes = {
  /** Lime-cement terrace after years of rain: algae, ponding rings, map cracks mended with cement. The worst blots come from
   *  the macro map (shading.js), where they do not return every four metres. */
  roof_terrace(s) {
    const { n, count, U, V, height, rough } = s;
    const tone = fbm(n, 3, 3, 5, 'terrace/tone', 0.58);
    const pond = fbm(n, 2, 2, 5, 'terrace/pond', 0.5);
    const mould = fbm(n, 9, 9, 5, 'terrace/mould', 0.64);
    const mid = fbm(n, 26, 26, 3, 'terrace/mid', 0.6);
    const speck = grain(n, 'terrace/speck');
    const c = cells(n, 7, 7, U, V, 'terrace/net', 0.95);
    const wx = fbm(n, 8, 8, 4, 'terrace/wx', 0.6);
    const wy = fbm(n, 8, 8, 4, 'terrace/wy', 0.6);
    const net = warp(c.edge, n, wx, wy, s.px(0.16));
    const mended = fbm(n, 3, 3, 3, 'terrace/mended');
    const base = rgb(0xbdb4a4);
    const pale = rgb(0xd0c8b8);
    const black = rgb(0x47433a);
    const olive = rgb(0x6f6a50);
    const soft = 0.5 * s.du;
    for (let i = 0; i < count; i++) {
      s.set(i, base, 1 + 0.08 * mid[i] + 0.06 * speck[i]);
      s.mix(i, pale, 0.45 * smooth(0, 0.6, tone[i]));
      const m = smooth(0.02, 0.5, mould[i] + 0.35 * pond[i]);
      s.mix(i, olive, 0.34 * m);
      s.mix(i, black, 0.26 * m * m);
      for (const at of [0.12, 0.2, 0.31]) s.mix(i, olive, 0.22 * Math.exp(-(((pond[i] - at) / 0.012) ** 2)));
      const fixed = mended[i] > 0.05;
      const line = fixed ? smooth(0.022 + soft, 0.014, net[i] + 0.004 * mid[i]) : smooth(0.0022 + soft, 0.0006, net[i]);
      let h = tone[i] * 0.004 - smooth(0.05, 0.6, pond[i]) * 0.006 + mid[i] * 0.0008 + speck[i] * 0.0003;
      if (fixed) {
        s.mix(i, pale, line * 0.6);
        h += line * 0.0016;
      } else {
        s.mix(i, black, line * 0.8);
        h -= line * 0.002;
      }
      height[i] = h;
      rough[i] = 0.92 - 0.06 * m;
    }
    return { occlusion: 0.9 };
  },

  /** Interlocking clay tiles, 215 x 320 mm exposed, eight across and five rows up the slope; lower edge of each on top. */
  roof_tile(s) {
    const { n, count, U, V, height, rough } = s;
    const across = Math.round(U / 0.215);
    const rows = Math.round(V / 0.32);
    const total = across * rows;
    const tone = perId(total, 'tiles/tone');
    const fresh = perId(total, 'tiles/fresh');
    const slip = perId(total, 'tiles/slip', -1, 1);
    const roll = perId(total, 'tiles/roll', -1, 1);
    const fine = fbm(n, 40, 40, 4, 'tiles/fine', 0.65);
    const mould = fbm(n, 9, 7, 6, 'tiles/mould', 0.62);
    const speck = grain(n, 'tiles/speck');
    const spots = cells(n, 38, 36, U, V, 'tiles/spots', 0.95);
    const sr = perId(spots.count, 'tiles/sr');
    const clay = rgb(0xaa5638);
    const orange = rgb(0xb4603d);
    const brown = rgb(0x74402d);
    const black = rgb(0x322b25);
    const lichen = rgb(0xa9a48c);
    const w = U / across;
    const l = V / rows;
    // Cross profile of one tile: overlapping roll at the left edge, two channels with a rib between them.
    const profile = (t) => {
      const lap = t < 0.17 ? 0.013 * Math.sqrt(Math.max(0, 1 - ((t - 0.085) / 0.085) ** 2)) : 0;
      const rib = 0.0075 * Math.exp(-(((t - 0.58) / 0.055) ** 2));
      const edge = t > 0.95 ? 0.006 * smooth(0.95, 1, t) : 0;
      return Math.max(lap, rib, edge);
    };
    for (let y = 0, i = 0; y < n; y++) {
      const v = ((y + 0.5) / n) * V;
      for (let x = 0; x < n; x++, i++) {
        const u = ((x + 0.5) / n) * U;
        const column = Math.floor(u / w);
        let row = Math.floor(v / l);
        const shift = slip[row * across + column] * 0.006 + 0.0015 * fine[i];
        const vv = v + shift;
        row = (((Math.floor(vv / l) % rows) + rows) % rows);
        const id = row * across + column;
        const t = vv / l - Math.floor(vv / l); // 0 at the lower edge
        const p = u / w - column;
        const nose = 0.0015 * (1 - smooth(0, 0.03, t));
        height[i] = profile(p) + 0.021 * (1 - t) - nose + roll[id] * (p - 0.5) * 0.004 + fine[i] * 0.0007 + speck[i] * 0.0002;
        s.set(i, fresh[id] > 0.9 ? orange : clay, 0.75 + 0.42 * tone[id] + 0.13 * fine[i] + 0.06 * speck[i]);
        s.mix(i, brown, 0.5 * smooth(0.3, 0.9, tone[(id * 5 + 2) % total]));
        const old = fresh[id] > 0.9 ? 0.6 : 1;
        const m = smooth(-0.1, 0.55, mould[i] + 0.25 * t + (profile(p) < 0.002 ? 0.12 : -0.12)) * old;
        s.mix(i, black, 0.62 * m);
        s.mix(i, black, 0.6 * smooth(0.1, 0, t) * 0.4 + 0.7 * smooth(0.965, 1, t));
        const r = sr[spots.id[i]];
        if (r < 0.2) s.mix(i, lichen, 0.55 * old * smooth(0.03 * r + 0.004, 0.02 * r, spots.f1[i] * (1 + 0.5 * fine[i])));
        rough[i] = 0.9;
      }
    }
    return { occlusion: 1 };
  },

  /** Rice straw thatch in overlapping courses, weathered grey-brown, combed down the slope. */
  roof_thatch(s) {
    const { n, count, height, rough } = s;
    const lay = fbm(n, 6, 5, 3, 'thatch/lay');
    const angle = new Float32Array(count);
    for (let i = 0; i < count; i++) angle[i] = Math.PI / 2 + lay[i] * 0.35;
    const strands = smear(grain(n, 'thatch/strands'), n, angle, 26);
    const tone = fbm(n, 4, 3, 5, 'thatch/tone', 0.6);
    const ragged = fbm(n, 24, 2, 4, 'thatch/ragged', 0.6);
    const courses = 4;
    const straw = rgb(0x9d8a62);
    const grey = rgb(0x7c7260);
    const dark = rgb(0x3f3626);
    for (let y = 0, i = 0; y < n; y++) {
      for (let x = 0; x < n; x++, i++) {
        const q = ((y + 0.5) / n) * courses + ragged[i] * 0.16;
        const t = q - Math.floor(q); // 0 at the cut lower end of a course
        height[i] = 0.034 * (1 - t) ** 0.8 + strands[i] * 0.022 + tone[i] * 0.004;
        s.set(i, straw, 1 + 2.4 * strands[i] + 0.12 * tone[i]);
        s.mix(i, grey, 0.55 * smooth(-0.2, 0.5, tone[i]));
        s.mix(i, dark, 0.7 * smooth(0.9, 1, t) + 0.35 * smooth(0.02, -0.12, strands[i]));
        rough[i] = 0.95;
      }
    }
    const rng = new Rng('thatch/loose');
    const tones = [0xb7a06f, 0x8f7e59, 0xc4b181, 0x74684f].map(rgb);
    for (let k = 0; k < 900; k++) {
      const x = rng.float() * n;
      const y = rng.float() * n;
      const a = -Math.PI / 2 + rng.gaussian(0, 0.16);
      const l = s.px(rng.range(0.08, 0.26));
      const t = ((y / n) * courses) % 1;
      const z = 0.034 * (1 - t) ** 0.8 + 0.004 + rng.range(0, 0.004);
      blade(s, x, y, x + Math.cos(a) * l, y + Math.sin(a) * l, s.px(0.0018), s.px(0.0014), z, z + 0.02 * (l / (n / courses)), rng.pick(tones), { thick: 0.0014, rough: 0.9 });
    }
    return { occlusion: 0.9, relief: 0.8 };
  },

  /** Corrugated sheet, 76 mm pitch and 18 mm deep, corrugations along v, lapped sheets, hook bolts, rust from laps and bolts. */
  metal_sheet(s) {
    const { n, count, U, V, height, rough } = s;
    const waves = Math.round(U / 0.076);
    const buckle = fbm(n, 2, 3, 3, 'sheet/buckle');
    const tone = fbm(n, 3, 3, 5, 'sheet/tone', 0.6);
    const fine = fbm(n, 40, 30, 4, 'sheet/fine', 0.65);
    const speck = grain(n, 'sheet/speck');
    const spots = fbm(n, 15, 13, 5, 'sheet/spots', 0.64);
    const rng = new Rng('sheet/bolts');
    const bolts = [];
    for (const v of [0.05, 0.52]) {
      for (let k = 0; k < waves; k += 5) bolts.push([((k + 0.0) / waves) * n, v * n]);
    }
    const runs = bolts.map(([x, y]) => [x, y, s.n * rng.range(0.1, 0.42), s.px(rng.range(0.006, 0.014)), rng.range(0.45, 1)]);
    for (let k = 0; k < 26; k++) runs.push([rng.float() * n, 0.002 * n, n * rng.range(0.03, 0.2), s.px(rng.range(0.006, 0.026)), rng.range(0.3, 0.9)]);
    const run = drips(n, runs, 'sheet/run');
    const coat = rgb(0xb2b7ba);
    const chalk = rgb(0xc9ccce);
    const grime = rgb(0x6b6a64);
    const rustLight = rgb(0xa9683c);
    const rustDark = rgb(0x5f3621);
    const boltR = s.px(0.013);
    s.metal = new Float32Array(count);
    for (let y = 0, i = 0; y < n; y++) {
      const v = (y + 0.5) / n;
      const lap = smooth(0.0, 0.0015, v) * smooth(0.024, 0.0225, v); // sheet end lying on the next sheet
      for (let x = 0; x < n; x++, i++) {
        const u = (x + 0.5) / n;
        const phase = u * waves * TAU;
        const crest = Math.cos(phase);
        const side = u * 2 - Math.floor(u * 2); // two sheets per tile
        const seam = side < 0.012 ? 1 : 0;
        height[i] = 0.009 * crest + buckle[i] * 0.004 + seam * 0.0012 + lap * 0.0012 + fine[i] * 0.00012 + speck[i] * 0.00004;
        s.set(i, coat, 1 + 0.05 * tone[i] + 0.035 * fine[i]);
        s.mix(i, chalk, 0.4 * smooth(-0.1, 0.6, tone[i]) * (0.5 + 0.5 * crest));
        s.mix(i, grime, (0.12 + 0.3 * smooth(0, 0.6, -tone[i])) * (0.55 - 0.45 * crest));
        const edge = Math.max(smooth(0.03, 0.0, v) * 0.75, side < 0.02 ? 0.4 : 0);
        const r = clamp01(run[i] * 0.95 + smooth(0.3, 0.6, spots[i] + 0.35 * edge) + edge * 0.35 * smooth(-0.2, 0.4, spots[i]));
        const heavy = smooth(0.45, 0.95, r + 0.25 * fine[i]);
        s.mix(i, rustLight, smooth(0.08, 0.6, r) * 0.8);
        s.mix(i, rustDark, heavy * 0.75);
        rough[i] = lerp(0.48 + 0.1 * smooth(-0.3, 0.5, tone[i]), 0.94, smooth(0.1, 0.6, r));
        s.metal[i] = 0;
      }
    }
    for (const [x, y] of bolts) {
      const reach = boltR + 2;
      for (let b = -reach; b <= reach; b++) {
        for (let a = -reach; a <= reach; a++) {
          const d = Math.hypot(a, b);
          if (d > boltR + 1) continue;
          const i = (((Math.floor(y + b) % n) + n) % n) * n + (((Math.floor(x + a) % n) + n) % n);
          const head = d < boltR * 0.5;
          const k = clamp01(boltR + 0.5 - d);
          height[i] += k * (head ? 0.006 : 0.0025);
          s.mix(i, head ? rustDark : grime, k * 0.8);
        }
      }
    }
    return { occlusion: 0.5 };
  },

  /** Six vertical planks, oiled or bare and weathered, with ring figure, knots, drying cracks and nail heads. */
  wood(s) {
    const { n, count, U, V, height, rough } = s;
    const planks = Math.round(U / 0.15);
    const { figure, knotty, fibre } = woodFigure(s, 'wood', planks);
    const tone = perId(planks, 'wood/tone');
    const lie = perId(planks, 'wood/lie', -1, 1);
    const cloud = fbm(n, 5, 3, 5, 'wood/cloud', 0.6);
    const speck = grain(n, 'wood/speck');
    const check = cracks(n, 'wood/check', { count: 13, length: 0.24, heading: Math.PI / 2, wander: 0.03, branch: 0, width: s.px(0.0013), step: 0.02 });
    const early = rgb(0x8a6242);
    const late = rgb(0x4a3120);
    const silver = rgb(0x8d8272);
    const dark = rgb(0x1e1610);
    const w = U / planks;
    for (let y = 0, i = 0; y < n; y++) {
      const v = ((y + 0.5) / n) * V;
      for (let x = 0; x < n; x++, i++) {
        const u = ((x + 0.5) / n) * U;
        const p = Math.min(planks - 1, Math.floor(u / w));
        const gap = Math.min(u - p * w, (p + 1) * w - u);
        const f = figure[i];
        const k = 0.78 + 0.45 * tone[p] + 0.05 * speck[i];
        s.set(i, [lerp(early[0], late[0], f) * k, lerp(early[1], late[1], f) * k, lerp(early[2], late[2], f) * k]);
        s.mix(i, late, knotty[i] * 0.75);
        s.mix(i, silver, 0.3 * smooth(0, 0.6, cloud[i]));
        s.mix(i, dark, 0.45 * smooth(0, 0.6, -cloud[i]) * 0.6);
        let h = lie[p] * 0.0012 - f * 0.0007 + fibre[i] * 0.0002 + speck[i] * 0.00008 + knotty[i] * 0.0005;
        if (check[i] > 0.02) {
          s.mix(i, dark, check[i] * 0.85);
          h -= check[i] * 0.0016;
        }
        const seam = smooth(0.0016 + s.du * 0.5, 0.0008, gap);
        h -= 0.0045 * seam + 0.0009 * smooth(0.006, 0, gap);
        s.mix(i, dark, seam * 0.9);
        const lx = u - (p + 0.5) * w;
        for (const at of [0.15, 1.05]) {
          const d = Math.hypot(Math.abs(lx) - w * 0.28, v - at);
          if (d < 0.0055) {
            s.mix(i, dark, 0.8 * smooth(0.0055, 0.004, d));
            h -= 0.0004;
          }
        }
        height[i] = h;
        rough[i] = 0.62 + 0.2 * smooth(-0.2, 0.6, cloud[i]) - 0.1 * f;
      }
    }
    return { occlusion: 1 };
  },

  /** The same planks under oil paint: brush ridges, cracks along the grain, chips along edges, grime at hand height. */
  wood_painted(s) {
    const { n, count, U, height, rough } = s;
    const planks = Math.round(U / 0.15);
    const { figure, fibre } = woodFigure(s, 'painted', planks);
    const lie = perId(planks, 'painted/lie', -1, 1);
    const brush = noise(n, Math.min(n >> 1, 190), 5, 'painted/brush');
    const cloud = fbm(n, 4, 3, 5, 'painted/cloud', 0.6);
    const chip = fbm(n, 24, 9, 5, 'painted/chip', 0.66);
    const speck = grain(n, 'painted/speck');
    const check = cracks(n, 'painted/check', { count: 12, length: 0.16, heading: Math.PI / 2, wander: 0.03, branch: 0, width: s.px(0.0009), step: 0.02 });
    const paint = rgb(0xf4f3ef);
    const grime = rgb(0x8f877a);
    const wood = rgb(0x5d4631);
    const primer = rgb(0xb3aa9b);
    const w = U / planks;
    for (let y = 0, i = 0; y < n; y++) {
      for (let x = 0; x < n; x++, i++) {
        const u = ((x + 0.5) / n) * U;
        const p = Math.min(planks - 1, Math.floor(u / w));
        const gap = Math.min(u - p * w, (p + 1) * w - u);
        const nearEdge = smooth(0.02, 0.0, gap);
        const c = chip[i] + 0.33 * nearEdge;
        const lost = smooth(0.5, 0.52, c);
        const bared = smooth(0.46, 0.48, c) * (1 - lost);
        s.set(i, paint, 1 + 0.025 * brush[i] + 0.02 * speck[i] - 0.03 * figure[i]);
        s.mix(i, grime, 0.12 + 0.24 * smooth(0, 0.6, cloud[i]) + 0.22 * nearEdge);
        s.mix(i, primer, bared * 0.8);
        s.mix(i, wood, lost * 0.9);
        let h = lie[p] * 0.0009 + brush[i] * 0.00013 * (1 - lost) - figure[i] * 0.0003 + fibre[i] * 0.0001 * lost - lost * 0.0005 - bared * 0.0002;
        if (check[i] > 0.02) {
          s.mix(i, wood, check[i] * 0.7);
          h -= check[i] * 0.0007;
        }
        const seam = smooth(0.0016 + s.du * 0.5, 0.0008, gap);
        h -= 0.0042 * seam + 0.0008 * smooth(0.005, 0, gap);
        s.mix(i, wood, seam * 0.9);
        s.shade(i, 1 - 0.6 * seam);
        height[i] = h;
        rough[i] = lerp(0.46 + 0.16 * smooth(-0.1, 0.6, cloud[i]), 0.85, lost);
      }
    }
    return { occlusion: 1 };
  },

  /** Enamel on steel: slightly wavy film, dust, chips with rust halos and short runs. */
  metal_painted(s) {
    const { n, count, height, rough } = s;
    const peel = fbm(n, 60, 60, 3, 'enamel/peel', 0.6);
    const cloud = fbm(n, 3, 3, 5, 'enamel/cloud', 0.6);
    const edge = fbm(n, 50, 50, 3, 'enamel/edge', 0.6);
    const speck = grain(n, 'enamel/speck');
    const rng = new Rng('enamel/chips');
    const chips = Array.from({ length: 26 }, () => [rng.float() * n, rng.float() * n, s.px(0.0015 + 0.0085 * rng.float() ** 3)]);
    const spot = new Float32Array(count).fill(9);
    for (const [x, y, r] of chips) {
      const reach = Math.ceil(r * 3 + 3);
      for (let b = -reach; b <= reach; b++) {
        for (let a = -reach; a <= reach; a++) {
          const i = (((Math.floor(y + b) % n) + n) % n) * n + (((Math.floor(x + a) % n) + n) % n);
          spot[i] = Math.min(spot[i], (Math.hypot(a, b) / r) * (1 + 0.55 * edge[i]));
        }
      }
    }
    const run = drips(n, chips.filter((c) => c[2] > s.px(0.003)).map(([x, y, r]) => [x, y, s.px(rng.range(0.03, 0.14)), r * 0.7, 0.6]), 'enamel/run');
    const paint = rgb(0xf4f4f2);
    const dust = rgb(0xa79c88);
    const rust = rgb(0x8a4f2c);
    const steel = rgb(0x4f3c30);
    s.metal = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const film = 0.08 + 0.22 * smooth(-0.1, 0.6, cloud[i]);
      s.set(i, paint, 1 + 0.012 * speck[i]);
      s.mix(i, dust, film);
      const bare = smooth(1.12, 0.95, spot[i]);
      s.mix(i, rust, Math.max(0.75 * smooth(2.4, 1, spot[i]), 0.6 * run[i]));
      s.mix(i, steel, bare * 0.85);
      height[i] = peel[i] * 0.00006 - bare * 0.00035 + 0.00025 * smooth(1.7, 1.1, spot[i]) * (1 - bare);
      rough[i] = lerp(0.34 + 0.35 * film, 0.9, Math.max(bare, 0.7 * run[i]));
    }
    return { occlusion: 0.5 };
  },

  /** Galvanised or dull stainless steel: zinc spangle, water marks, fine scratches. */
  metal_bare(s) {
    const { n, count, U, V, height, rough } = s;
    const spangle = cells(n, 46, 46, U, V, 'zinc/spangle', 0.95);
    const tone = perId(spangle.count, 'zinc/tone', -1, 1);
    const cloud = fbm(n, 4, 3, 5, 'zinc/cloud', 0.6);
    const scratch = scratches(n, 'zinc/scratch', 46, 0.3, 0.55);
    const speck = grain(n, 'zinc/speck');
    const zinc = rgb(0xc2c5c7);
    const stain = rgb(0x908f8a);
    s.metal = new Float32Array(count).fill(1);
    for (let i = 0; i < count; i++) {
      const t = tone[spangle.id[i]];
      const dull = smooth(-0.15, 0.6, cloud[i]);
      s.set(i, zinc, 1 + 0.07 * t + 0.02 * speck[i]);
      s.mix(i, stain, 0.45 * dull);
      s.shade(i, 1 + 0.12 * scratch[i]);
      height[i] = cloud[i] * 0.0003 - scratch[i] * 0.00005;
      rough[i] = 0.34 + 0.06 * t + 0.2 * dull + 0.08 * scratch[i];
    }
    return { occlusion: 0 };
  },

  /** Beaten gilt metal, bright on the dimples' rims, brown tarnish in the hollows. */
  metal_gilt(s) {
    const { n, count, U, V, height, rough } = s;
    const dents = cells(n, 22, 22, U, V, 'gilt/dents', 0.8);
    const deep = perId(dents.count, 'gilt/deep');
    const cloud = fbm(n, 4, 4, 5, 'gilt/cloud', 0.6);
    const speck = grain(n, 'gilt/speck');
    const gold = rgb(0xe9c06c);
    const brown = rgb(0x7a5426);
    s.metal = new Float32Array(count).fill(1);
    for (let i = 0; i < count; i++) {
      const r = U / 22;
      const bowl = clamp01(1 - dents.f1[i] / (r * 0.75));
      const tarnish = clamp01(0.5 * smooth(-0.1, 0.6, cloud[i]) + 0.25 * bowl * deep[dents.id[i]]);
      s.set(i, gold, 1 + 0.03 * speck[i]);
      s.mix(i, brown, tarnish * 0.6);
      height[i] = -bowl * bowl * 0.0006 * (0.4 + deep[dents.id[i]]) + cloud[i] * 0.0004;
      rough[i] = 0.24 + 0.32 * tarnish;
    }
    return { occlusion: 0.5 };
  },

  /** Rolling shutter: curved interlocking slats every 80 mm, dents, dust in the grooves, a little rust. */
  shutter(s) {
    const { n, count, V, height, rough } = s;
    const slats = Math.round(V / 0.08);
    const tone = perId(slats, 'shutter/tone', -1, 1);
    const push = perId(slats, 'shutter/push', -1, 1);
    const dent = fbm(n, 5, 4, 4, 'shutter/dent', 0.5);
    const cloud = fbm(n, 3, 3, 5, 'shutter/cloud', 0.6);
    const fibre = noise(n, 130, 5, 'shutter/fibre');
    const spots = fbm(n, 22, 12, 5, 'shutter/spots', 0.65);
    const speck = grain(n, 'shutter/speck');
    const scratch = scratches(n, 'shutter/scratch', 30, 0.25, 0.5, 0.1);
    const coat = rgb(0xc9cdce);
    const dust = rgb(0x8b8273);
    const rust = rgb(0x84502f);
    const dark = rgb(0x35322d);
    for (let y = 0, i = 0; y < n; y++) {
      const q = ((y + 0.5) / n) * slats;
      const k = Math.floor(q);
      const t = q - k;
      // Convex curtain profile with a rolled hook at the lower edge.
      const curve = 0.0085 * Math.sqrt(Math.max(0, 1 - ((t - 0.56) / 0.52) ** 2)) + 0.0035 * Math.exp(-(((t - 0.1) / 0.055) ** 2));
      const groove = Math.max(smooth(0.045, 0.0, t), smooth(0.975, 1, t));
      for (let x = 0; x < n; x++, i++) {
        const warpAmount = clamp01(0.5 + dent[i]);
        height[i] = curve * (0.88 + 0.2 * warpAmount) - groove * 0.004 + dent[i] * 0.003 + push[k] * 0.0006 + speck[i] * 0.00003;
        s.set(i, coat, 1 + 0.03 * tone[k] + 0.02 * speck[i] + 0.05 * scratch[i]);
        const film = clamp01(0.16 + 0.5 * groove + 0.42 * smooth(0.45, 0.0, t) * smooth(-0.4, 0.5, fibre[i] + cloud[i]) + 0.2 * smooth(0, 0.6, cloud[i]));
        s.mix(i, dust, film * 0.62);
        const r = smooth(0.36, 0.62, spots[i] + 0.28 * groove);
        s.mix(i, rust, r * 0.75);
        s.mix(i, dark, groove * 0.55);
        rough[i] = lerp(0.42 + 0.35 * film, 0.92, r);
      }
    }
    return { occlusion: 0.9 };
  },

  /** Window pane against a dark room: faint dust, slightly wavy so that reflections bend. */
  glass(s) {
    const { n, count, height, rough } = s;
    const wave = fbm(n, 2, 2, 3, 'glass/wave', 0.4);
    const dust = fbm(n, 4, 3, 6, 'glass/dust', 0.64);
    const fibre = noise(n, 70, 2, 'glass/fibre');
    const speck = grain(n, 'glass/speck');
    const base = rgb(0x35423f);
    const film = rgb(0x8b8679);
    for (let i = 0; i < count; i++) {
      const d = clamp01(0.05 + 0.24 * smooth(0, 0.6, dust[i]) + 0.1 * smooth(0.1, 0.7, fibre[i]));
      s.set(i, base, 1 + 0.15 * wave[i]);
      s.mix(i, film, d * 0.5 * (1 + 0.15 * speck[i]));
      height[i] = wave[i] * 0.0007;
      rough[i] = 0.05 + 0.5 * d;
    }
    return { occlusion: 0 };
  },

  /** A pane that one looks through: as good as clean, with a breath of dust. */
  glass_clear(s) {
    const { n, count, height, rough } = s;
    const wave = fbm(n, 2, 2, 2, 'pane/wave', 0.4);
    const film = fbm(n, 3, 3, 6, 'pane/film', 0.6);
    const pane = rgb(0x39464a);
    const dust = rgb(0x8b8679);
    for (let i = 0; i < count; i++) {
      const d = smooth(-0.1, 0.8, film[i]);
      s.set(i, pane, 1 + 0.05 * wave[i]);
      s.mix(i, dust, 0.01 + 0.05 * d);
      height[i] = wave[i] * 0.0002;
      rough[i] = 0.035 + 0.1 * d;
    }
    return { occlusion: 0 };
  },

  /** What one makes out of a room from the sunny street: next to nothing, with a hint of shelves and stacked things. */
  interior_dark(s) {
    const { n, count, U, V, height, rough } = s;
    const rows = [0.42, 0.36, 0.4, 0.38, 0.44].map((h, r, all) => ({ h: (h * V) / all.reduce((a, b) => a + b, 0), joints: Array.from({ length: 5 }, (_, k) => ((k + 0.37 * r) * U) / 5 % U).sort((a, b) => a - b) }));
    const m = masonry(n, U, V, rows);
    const tone = perId(m.count, 'room/tone');
    const warmth = perId(m.count, 'room/warm');
    const cloud = fbm(n, 2, 2, 3, 'room/cloud');
    const raw = new Float32Array(count);
    const hue = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      raw[i] = 0.6 + 0.55 * tone[m.id[i]] - (m.jv[i] < 0.02 ? 0.2 : 0);
      hue[i] = warmth[m.id[i]];
    }
    const soft = blur(raw, n, s.px(0.07), 2);
    const softHue = blur(hue, n, s.px(0.05), 2);
    const cool = rgb(0x262829);
    const warm = rgb(0x33291f);
    for (let i = 0; i < count; i++) {
      const t = softHue[i];
      const k = soft[i] * (1 + 0.4 * cloud[i]);
      s.set(i, [lerp(cool[0], warm[0], t) * k, lerp(cool[1], warm[1], t) * k, lerp(cool[2], warm[2], t) * k]);
      height[i] = 0;
      rough[i] = 1;
    }
    return { occlusion: 0 };
  },

  /** Plain-woven cotton canvas or tarpaulin: threads, slubs, soft creases, water stains. */
  fabric(s) {
    const { n, count, height, rough } = s;
    const threads = 128;
    const slubU = noise(n, 8, threads, 'cloth/slub-u');
    const slubV = noise(n, threads, 8, 'cloth/slub-v');
    const cloud = fbm(n, 3, 3, 5, 'cloth/cloud', 0.6);
    const crease = fbm(n, 2, 3, 2, 'cloth/crease', 0.35);
    const speck = grain(n, 'cloth/speck');
    const cloth = rgb(0xf3f2ee);
    const stain = rgb(0xb7ad99);
    for (let y = 0, i = 0; y < n; y++) {
      const b = ((y + 0.5) / n) * threads;
      const row = Math.floor(b);
      const yb = Math.sin((b - row) * Math.PI);
      for (let x = 0; x < n; x++, i++) {
        const a = ((x + 0.5) / n) * threads;
        const column = Math.floor(a);
        const xa = Math.sin((a - column) * Math.PI);
        const over = (row + column) % 2 === 0; // weft on top
        const thread = over ? yb * (0.55 + 0.45 * xa) : xa * (0.55 + 0.45 * yb);
        const slub = over ? slubU[i] : slubV[i];
        height[i] = thread * 0.00042 * (1 + 0.3 * slub) + crease[i] * 0.011;
        s.set(i, cloth, 0.86 + 0.14 * thread + 0.05 * slub + 0.02 * speck[i]);
        s.mix(i, stain, 0.22 * smooth(0.05, 0.6, cloud[i]) + 0.12 * Math.exp(-(((cloud[i] - 0.14) / 0.02) ** 2)));
        rough[i] = 0.92;
      }
    }
    return { occlusion: 0.6 };
  },

  /** A heap of roundish things the size of an orange or an onion; the vertex tint says which. */
  goods(s) {
    const { n, count, U, V, height, rough } = s;
    const layers = [0, 1, 2].map((k) => {
      const c = cells(n, 11, 11, U, V, `heap/${k}`, 0.75);
      return { ...c, size: perId(c.count, `heap/s${k}`), tone: perId(c.count, `heap/t${k}`), here: perId(c.count, `heap/h${k}`), ax: perId(c.count, `heap/x${k}`, -1, 1), ay: perId(c.count, `heap/y${k}`, -1, 1) };
    });
    const skin = fbm(n, 50, 50, 3, 'heap/skin', 0.65);
    const speck = grain(n, 'heap/speck');
    const base = rgb(0xffffff);
    const warm = rgb(0xe8d3b4);
    const dark = rgb(0x332a20);
    const r0 = U / 11;
    height.fill(-0.03);
    for (let i = 0; i < count; i++) s.set(i, dark, 1);
    for (const [k, c] of layers.entries()) {
      for (let i = 0; i < count; i++) {
        const id = c.id[i];
        if (k > 0 && c.here[id] < 0.35) continue;
        const r = r0 * (0.46 + 0.14 * c.size[id]);
        const d = c.f1[i];
        if (d >= r) continue;
        const z = Math.sqrt(r * r - d * d) - r0 * 0.4 + k * r0 * 0.3;
        if (z <= height[i]) continue;
        height[i] = z + skin[i] * 0.0004;
        const facing = Math.sqrt(1 - (d / r) ** 2);
        s.set(i, base, (0.7 + 0.3 * c.tone[id]) * (1 + 0.05 * skin[i] + 0.03 * speck[i]));
        s.mix(i, warm, 0.5 * c.tone[(id * 3 + 1) % c.count] + 0.25 * (1 - facing));
        // Stalk end of each fruit.
        const sx = c.dx[i] - c.ax[id] * r * 0.5;
        const sy = c.dy[i] - c.ay[id] * r * 0.5;
        const stalk = smooth(0.0065, 0.003, Math.hypot(sx, sy));
        s.mix(i, dark, stalk * 0.6);
        rough[i] = 0.42 + 0.2 * c.size[id];
      }
    }
    return { occlusion: 0.9, relief: 0.85 };
  },

  /** Moulded polyethylene, sun-bleached, with scuffs and dust runs. */
  plastic(s) {
    const { n, count, height, rough } = s;
    const matte = fbm(n, 90, 90, 2, 'plastic/matte', 0.7);
    const cloud = fbm(n, 3, 3, 5, 'plastic/cloud', 0.6);
    const fibre = noise(n, 80, 3, 'plastic/fibre');
    const scuff = scratches(n, 'plastic/scuff', 60, 0.16, 0.6);
    const speck = grain(n, 'plastic/speck');
    const body = rgb(0xf4f3f0);
    const dust = rgb(0xaaa08d);
    for (let i = 0; i < count; i++) {
      s.set(i, body, 1 + 0.012 * speck[i]);
      s.mix(i, dust, 0.07 + 0.2 * smooth(0, 0.6, cloud[i]) + 0.14 * smooth(0.1, 0.7, fibre[i]) * smooth(-0.4, 0.3, cloud[i]));
      s.shade(i, 1 - 0.1 * scuff[i]);
      height[i] = matte[i] * 0.00007 - scuff[i] * 0.00008 + cloud[i] * 0.0006;
      rough[i] = 0.42 + 0.16 * smooth(-0.2, 0.6, cloud[i]) + 0.2 * scuff[i];
    }
    return { occlusion: 0.4 };
  },

  /** Rubber: tread blocks separated by grooves along u, dust in the grooves. */
  rubber(s) {
    const { n, count, U, V, height, rough } = s;
    const wear = fbm(n, 5, 5, 5, 'rubber/wear', 0.6);
    const speck = grain(n, 'rubber/speck');
    const body = rgb(0x2b2b2d);
    const dust = rgb(0x6d6558);
    for (let y = 0, i = 0; y < n; y++) {
      const v = ((y + 0.5) / n) * V;
      const a = Math.abs(((v / 0.025) % 1) - 0.5) * 0.025;
      for (let x = 0; x < n; x++, i++) {
        const u = ((x + 0.5) / n) * U;
        const lane = Math.floor(v / 0.025);
        const sipe = Math.abs((((u + lane * 0.0125 + (((v / 0.025) % 1) - 0.5) * 0.012) / 0.025) % 1) - 0.5) * 0.025;
        const groove = Math.max(smooth(0.0105, 0.0118, a), 0.7 * smooth(0.0112, 0.0122, sipe));
        height[i] = -groove * 0.0022 + speck[i] * 0.00005;
        s.set(i, body, 1 + 0.15 * wear[i] + 0.06 * speck[i]);
        s.mix(i, dust, 0.08 + 0.2 * smooth(-0.1, 0.6, wear[i]) + 0.25 * groove);
        rough[i] = 0.82 + 0.08 * groove;
      }
    }
    return { occlusion: 0.8 };
  },

  /** Vehicle enamel under a film of road dust, with polishing swirls. */
  car_paint(s) {
    const { n, count, height, rough } = s;
    const peel = fbm(n, 70, 70, 2, 'car/peel', 0.6);
    const cloud = fbm(n, 3, 3, 5, 'car/cloud', 0.6);
    const swirl = scratches(n, 'car/swirl', 90, 0.12, 0.35);
    const speck = grain(n, 'car/speck');
    const paint = rgb(0xffffff);
    const dust = rgb(0xb3a68e);
    for (let i = 0; i < count; i++) {
      const film = 0.05 + 0.2 * smooth(-0.1, 0.65, cloud[i] + 0.05 * speck[i]);
      s.set(i, paint, 1);
      s.mix(i, dust, film);
      height[i] = peel[i] * 0.000022;
      rough[i] = 0.17 + 0.75 * film + 0.08 * swirl[i];
    }
    return { occlusion: 0 };
  },
};
