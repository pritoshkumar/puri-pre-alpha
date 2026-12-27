// Walls and temple masonry. On walls v is height, so streaks and drips run towards -v. See recipes_ground.js for conventions.

import { Rng } from '../shared/rng.js';
import { blur, cells, clamp01, cracks, fbm, grain, lerp, noise, perId, smear, smooth } from './fields.js';
import { ashlar, bond, masonry, rounded } from './layouts.js';
import { rgb } from './surface.js';

const TAU = Math.PI * 2;

/** Directions of a trowel or brush: broad overlapping arcs. */
function strokesField(n, seed, base, spread) {
  const a = fbm(n, 3, 3, 2, `${seed}/dir`);
  for (let i = 0; i < a.length; i++) a[i] = base + a[i] * spread;
  return a;
}

/**
 * Rain streaks, 0..1. Mostly noise stretched along v, strongest where a slow second field says that water comes down; over it
 * a few single runs that start somewhere and fade downwards (towards -v). Lengths and widths in metres. `even` 0..1 spreads them:
 * nothing then stands out that would come back with every repeat.
 */
function streaks(s, seed, { count, length, width, even = 0 }) {
  const { n, U, V } = s;
  const field = new Float32Array(n * n);
  const rng = new Rng(seed, 'streaks');
  for (let k = 0; k < count; k++) {
    let x = rng.float() * n;
    const y = rng.float() * n;
    const l = (rng.range(0.3, 1) * length) / s.dv;
    const w = (rng.range(0.4, 1.4) * width) / s.du / 2;
    const strength = rng.range(0.3, 0.8);
    const steps = 12;
    const points = [];
    for (let j = 0; j <= steps; j++) {
      points.push([x, y - (l * j) / steps]);
      x += rng.range(-0.3, 0.3) * w;
    }
    // Drawn as short overlapping pieces, so that the value can rise softly at the top and fade along the streak.
    for (let j = 0; j < steps; j++) {
      const t = (j + 0.5) / steps;
      strokeSoft(field, n, points[j], points[j + 1], w * (1 - 0.35 * t), strength * Math.min(1, t * 5) * (1 - t) ** 0.8);
    }
  }
  const curtain = fbm(n, Math.max(4, Math.round(U / (width * 2.6))), 2, 4, `${seed}/curtain`, 0.6);
  const where = fbm(n, 3, Math.max(2, Math.round(V / 1.2)), 3, `${seed}/where`);
  for (let i = 0; i < field.length; i++) {
    const wet = lerp(smooth(-0.1, 0.5, where[i]), 0.45, even);
    const sheet = wet * smooth(0.0, 0.62, curtain[i] + 0.25 * (1 - even) * where[i]);
    field[i] = clamp01(0.75 * sheet + field[i] * (0.35 + 0.4 * wet));
  }
  return field;
}

/** Like stroke(), with a soft cross profile. */
function strokeSoft(field, n, [ax, ay], [bx, by], w, value) {
  const vx = bx - ax;
  const vy = by - ay;
  const l2 = vx * vx + vy * vy || 1e-9;
  const reach = w + 1;
  for (let y = Math.floor(Math.min(ay, by) - reach); y <= Math.max(ay, by) + reach; y++) {
    const row = (((y % n) + n) % n) * n;
    for (let x = Math.floor(Math.min(ax, bx) - reach); x <= Math.max(ax, bx) + reach; x++) {
      const qx = x + 0.5 - ax;
      const qy = y + 0.5 - ay;
      const t = clamp01((qx * vx + qy * vy) / l2);
      const ex = qx - vx * t;
      const ey = qy - vy * t;
      const d = Math.sqrt(ex * ex + ey * ey) / reach;
      if (d >= 1) continue;
      const v = value * (1 - d * d) ** 2;
      const i = row + (((x % n) + n) % n);
      if (v > field[i]) field[i] = v;
    }
  }
}

/** Painted cement plaster shared by both plaster materials. */
function plasterBase(s, seed) {
  const { n, count, height, rough } = s;
  const speck = grain(n, `${seed}/speck`);
  const trowel = smear(speck, n, strokesField(n, `${seed}/trowel`, 0.35, 1.5), 24);
  const wave = fbm(n, 3, 3, 4, `${seed}/wave`, 0.45);
  const mottle = fbm(n, 7, 7, 4, `${seed}/mottle`, 0.55);
  const brush = smear(grain(n, `${seed}/brush`), n, strokesField(n, `${seed}/bdir`, Math.PI / 2, 0.35), 14);
  const sweep = fbm(n, 11, 11, 4, `${seed}/sweep`, 0.5);
  const crack = cracks(n, `${seed}/hair`, { count: 5, length: 0.4, wander: 0.55, branch: 0.7, width: s.px(0.0011), step: 0.008 });
  const paint = rgb(0xece7da);
  const warm = rgb(0xddd2ba);
  const dirt = rgb(0x6f665a);
  for (let i = 0; i < count; i++) {
    s.set(i, paint, 1 + 0.028 * speck[i] + 0.16 * brush[i] + 0.035 * mottle[i]);
    s.mix(i, warm, 0.35 * smooth(-0.1, 0.7, mottle[i]));
    let h = wave[i] * 0.005 + trowel[i] * 0.0036 + Math.abs(sweep[i]) * 0.0021 + speck[i] * 0.00022 + mottle[i] * 0.0009 + brush[i] * 0.0008;
    if (crack[i] > 0.02) {
      s.mix(i, dirt, crack[i] * 0.55);
      h -= crack[i] * 0.0011;
    }
    height[i] = h;
    rough[i] = 0.86 + 0.25 * trowel[i];
  }
  return { speck, mottle, crack, trowel };
}

/** Ashlar shared by the stone and the limewashed temple materials. */
function templeAshlar(s, seed) {
  const { n, U, V } = s;
  const heights = [0.32, 0.26, 0.36, 0.28, 0.34, 0.24, 0.32, 0.28].map((h) => (h * V) / 2.4);
  const wu = fbm(n, 12, 10, 4, `${seed}/wu`, 0.6);
  const wv = fbm(n, 12, 10, 4, `${seed}/wv`, 0.6);
  return masonry(n, U, V, ashlar(U, heights, 0.45, 1.1, seed), { du: wu, dv: wv, amount: 0.008 });
}

export const masonryRecipes = {
  plaster(s) {
    plasterBase(s, 'plaster');
    return { occlusion: 0.8 };
  },

  /**
   * The same wall after some monsoons: algae streaks, damp climbing from the foot, soot and algae under the next floor, paint
   * coming off in small flakes. As with the limewash nothing in it may be so large or so dark that it is recognised 3 m on.
   */
  plaster_stained(s) {
    const { n, count, V, height, rough } = s;
    const base = plasterBase(s, 'stained');
    const run = streaks(s, 'stained/run', { count: 80, length: 0.95, width: 0.05, even: 0.7 });
    const wide = streaks(s, 'stained/wide', { count: 22, length: 1.4, width: 0.28, even: 0.7 });
    const fibre = noise(n, 150, 3, 'stained/fibre');
    const damp = fbm(n, 2, 3, 5, 'stained/damp', 0.52);
    const peel = fbm(n, 24, 20, 5, 'stained/peel', 0.64);
    const zone = fbm(n, 4, 4, 3, 'stained/zone', 0.6);
    const tideline = fbm(n, 9, 2, 4, 'stained/tide', 0.5);
    const bloom = fbm(n, 5, 5, 5, 'stained/bloom', 0.6);
    const broken = fbm(n, 13, 13, 3, 'stained/broken', 0.6);
    const algae = rgb(0x3f3c31);
    const green = rgb(0x5d5f45);
    const wet = rgb(0x9d8f76);
    const render = rgb(0xaea699);
    const undercoat = rgb(0xf3efe4);
    const salt = rgb(0xf0ece2);
    for (let i = 0; i < count; i++) {
      // Walls are mapped by height, so v = 0 is the foot of the wall (and floor level every 3 m above it): damp climbs from
      // there to an uneven line, and the paint suffers most below it.
      const v = ((Math.floor(i / n) + 0.5) / n) * V;
      const below = v > V - 0.6 ? V - v : 0; // the wall just under the next floor level
      const climb = 0.4 + 0.2 * tideline[i] + 0.03 * broken[i] - (below > 0 ? 0 : v);
      const foot = (0.45 * smooth(-0.02, 0.1, climb) + 0.55 * smooth(0.02, 0.42, climb)) * smooth(0.55, 0, below + 0.22 * tideline[i] + 0.06 * broken[i]);
      // Paint lost in flakes: first an older coat of whitewash shows, then the cement below. The edge is a real step with a
      // lifted rim.
      const p = peel[i] + 0.06 * base.mottle[i] + 0.27 * foot + 0.26 * zone[i] - 0.05;
      const lost = smooth(0.46, 0.49, p);
      const deep = smooth(0.56, 0.6, p);
      const rim = Math.exp(-(((p - 0.45) / 0.02) ** 2));
      if (lost > 0) {
        s.mix(i, undercoat, 0.5 * lost * (1 - deep));
        s.mix(i, render, deep * (0.42 + 0.08 * base.speck[i]));
      }
      s.shade(i, 1 + 0.04 * rim * (1 - lost));
      // Damp: brownish, with a darker line here and there where it stood, and a pale bloom of salt beyond it.
      const w = Math.max(0.36 * smooth(0.05, 0.5, damp[i]), foot);
      const stood = smooth(-0.05, 0.35, broken[i]);
      const tide = Math.max(0.35 * Math.exp(-(((damp[i] - 0.1) / 0.03) ** 2)), below > 0 ? 0 : 0.9 * Math.exp(-(((climb - 0.02) / 0.02) ** 2))) * stood;
      s.mix(i, wet, 0.42 * w + 0.2 * tide);
      s.mix(i, salt, 0.4 * smooth(0.3, 0.6, bloom[i]) * smooth(0.02, 0.09, damp[i]) * (1 - w));
      const soot = run[i] * 0.8 + wide[i] * 0.55;
      const grime = clamp01((soot < 0.45 ? soot : 0.45 + 0.35 * (soot - 0.45)) * (0.78 + 0.5 * fibre[i]) + 0.1 * smooth(0.2, 0.7, bloom[i]));
      s.mix(i, green, grime * 0.32 + 0.1 * foot);
      s.mix(i, algae, grime * grime * 0.6);
      height[i] += -lost * 0.0007 - deep * 0.0012 + rim * (1 - lost) * 0.0006 - 0.0004 * grime;
      rough[i] = clamp01(rough[i] + 0.06 * lost + 0.04 * grime);
    }
    return { occlusion: 0.9 };
  },

  /** Cast concrete: shutter boards 0.2 m high, lapped marks, blow holes, rust from the reinforcement, water stains. */
  concrete(s) {
    const { n, count, U, V, height, rough } = s;
    const tone = fbm(n, 3, 3, 5, 'concrete/tone', 0.55);
    const mid = fbm(n, 18, 18, 4, 'concrete/mid', 0.6);
    const speck = grain(n, 'concrete/speck');
    const woodgrain = noise(n, 4, 180, 'concrete/board');
    const run = streaks(s, 'concrete/run', { count: 44, length: 0.8, width: 0.05, even: 0.7 });
    const pits = cells(n, 46, 46, U, V, 'concrete/pits', 0.95);
    const pit = perId(pits.count, 'concrete/pit');
    const crack = cracks(n, 'concrete/cracks', { count: 3, length: 0.5, wander: 0.4, branch: 0.4, width: s.px(0.0012), step: 0.008 });
    const boards = Math.round(V / 0.2);
    const level = perId(boards, 'concrete/level', -1, 1);
    const shade = perId(boards, 'concrete/shade', -1, 1);
    const base = rgb(0xb2ada3);
    const pale = rgb(0xc7c2b7);
    const dark = rgb(0x6d675c);
    const soot = rgb(0x3e3a33);
    for (let y = 0, i = 0; y < n; y++) {
      const v = ((y + 0.5) / n) * boards;
      const b = Math.floor(v);
      const seam = Math.min(v - b, b + 1 - v) * (V / boards);
      const fin = Math.exp(-((seam / 0.0022) ** 2));
      for (let x = 0; x < n; x++, i++) {
        s.set(i, base, 1 + 0.08 * shade[b] + 0.08 * mid[i] + 0.05 * speck[i] + 0.04 * woodgrain[i]);
        s.mix(i, pale, 0.36 * smooth(0.05, 0.65, tone[i])); // no large blotch may be recognised at the next repeat
        s.mix(i, dark, 0.2 * smooth(0.05, 0.7, -tone[i]) + 0.25 * fin);
        s.mix(i, soot, 0.42 * run[i] * (0.7 + 0.6 * mid[i]));
        let h = level[b] * 0.0009 + fin * 0.0014 + woodgrain[i] * 0.00035 + mid[i] * 0.0006 + speck[i] * 0.0002 + tone[i] * 0.0015;
        const p = pit[pits.id[i]];
        if (p < 0.5) {
          const hole = smooth(0.0015 + 0.01 * p * p, 0.0004, pits.f1[i]);
          h -= hole * 0.0028;
          s.shade(i, 1 - 0.5 * hole);
        }
        if (crack[i] > 0.02) {
          s.mix(i, soot, crack[i] * 0.6);
          h -= crack[i] * 0.0012;
        }
        height[i] = h;
        rough[i] = 0.86 + 0.08 * smooth(0, 0.6, -tone[i]);
      }
    }
    return { occlusion: 0.9 };
  },

  /** English bond in hand-moulded brick, 230 x 75 mm faces, lime-cement joints slightly raked. */
  brick(s) {
    const { n, count, U, V, height, rough } = s;
    const wu = fbm(n, 30, 24, 3, 'brick/wu', 0.6);
    const wv = fbm(n, 30, 24, 3, 'brick/wv', 0.6);
    const courses = Math.round(V / 0.085);
    const stretchers = Math.round(U / 0.24);
    const long = bond(U, V, stretchers, courses, [0]);
    const short = bond(U, V, stretchers * 2, courses, [0.5]);
    const m = masonry(n, U, V, long.map((r, k) => (k % 2 ? short[k] : r)), { du: wu, dv: wv, amount: 0.0032 });
    const tone = perId(m.count, 'brick/tone');
    const burn = perId(m.count, 'brick/burn');
    const lie = perId(m.count, 'brick/lie', -1, 1);
    const fine = fbm(n, 70, 60, 3, 'brick/fine', 0.75);
    const chip = fbm(n, 34, 28, 4, 'brick/chip', 0.6);
    const speck = grain(n, 'brick/speck');
    const run = streaks(s, 'brick/run', { count: 60, length: 0.8, width: 0.06, even: 0.7 });
    const bloom = fbm(n, 9, 8, 5, 'brick/bloom', 0.6);
    const orange = rgb(0xad6a50);
    const red = rgb(0x9b5643);
    const plum = rgb(0x7a4a40);
    const mortar = rgb(0xaaa08d);
    const salt = rgb(0xd9cfc0);
    const soot = rgb(0x3a322b);
    const soft = 0.6 * s.du;
    for (let i = 0; i < count; i++) {
      const id = m.id[i];
      const e = rounded(m.ju[i], m.jv[i], 0.007) - 0.005 - 0.006 * smooth(0.28, 0.75, chip[i]);
      const face = smooth(-soft, soft, e);
      const b = burn[id];
      s.set(i, b < 0.45 ? orange : b < 0.9 ? red : plum, 0.82 + 0.32 * tone[id] + 0.16 * fine[i] + 0.09 * speck[i]);
      s.mix(i, [mortar[0] * (1 + 0.14 * speck[i]), mortar[1] * (1 + 0.14 * speck[i]), mortar[2] * (1 + 0.14 * speck[i])], (1 - face) + 0.22 * face * smooth(0.3, 0.7, -chip[i]));
      s.mix(i, salt, 0.16 * smooth(0.2, 0.7, bloom[i]));
      s.mix(i, soot, 0.42 * run[i] + 0.16 * (1 - face));
      height[i] = lerp(-0.0055 + fine[i] * 0.0012 + speck[i] * 0.0004, lie[id] * 0.0016 + fine[i] * 0.0009 + speck[i] * 0.0003 - 0.002 * (1 - smooth(0, 0.006, e)), face);
      rough[i] = 0.92;
    }
    return { occlusion: 1.1 };
  },

  /** Laterite blocks, 0.4 x 0.2 m: rust red and ochre, riddled with worm-like cavities. */
  laterite(s) {
    const { n, count, U, V, height, rough } = s;
    const wu = fbm(n, 22, 16, 4, 'laterite/wu', 0.65);
    const wv = fbm(n, 22, 16, 4, 'laterite/wv', 0.65);
    const m = masonry(n, U, V, bond(U, V, Math.round(U / 0.4), Math.round(V / 0.2), [0, 0.5, 0.12, 0.62]), { du: wu, dv: wv, amount: 0.009 });
    const tone = perId(m.count, 'laterite/tone');
    const big = cells(n, 62, 42, U, V, 'laterite/big', 0.95);
    const bigR = perId(big.count, 'laterite/br');
    const small = cells(n, 150, 100, U, V, 'laterite/small', 0.95);
    const smallR = perId(small.count, 'laterite/sr');
    const mottle = fbm(n, 26, 18, 4, 'laterite/mottle', 0.6);
    const fine = fbm(n, 90, 60, 2, 'laterite/fine', 0.8);
    const speck = grain(n, 'laterite/speck');
    const run = streaks(s, 'laterite/run', { count: 50, length: 0.7, width: 0.06, even: 0.7 });
    const red = rgb(0xa05c3a);
    const ochre = rgb(0xbd8449);
    const wine = rgb(0x743c2b);
    const hollow = rgb(0x3d231a);
    const joint = rgb(0x8d7f69);
    const soot = rgb(0x37302a);
    const soft = 0.6 * s.du;
    for (let i = 0; i < count; i++) {
      const id = m.id[i];
      const e = rounded(m.ju[i], m.jv[i], 0.016) - 0.006;
      const face = smooth(-soft, soft, e);
      s.set(i, red, 0.8 + 0.35 * tone[id] + 0.1 * speck[i] + 0.12 * fine[i]);
      s.mix(i, ochre, 0.6 * smooth(0.12, 0.6, mottle[i]));
      s.mix(i, wine, 0.65 * smooth(0.1, 0.55, -mottle[i]));
      const a = bigR[big.id[i]];
      const b = smallR[small.id[i]];
      const pit = Math.max(
        a < 0.62 ? smooth(0.004 + 0.012 * a, 0.002 + 0.004 * a, big.f1[i] * (1 + 0.35 * fine[i])) : 0,
        b < 0.4 ? 0.7 * smooth(0.002 + 0.007 * b, 0.001, small.f1[i]) : 0,
      ) * face;
      s.mix(i, hollow, pit * 0.8);
      s.mix(i, joint, (1 - face) * 0.95);
      s.mix(i, soot, 0.4 * run[i]);
      const top = mottle[i] * 0.0022 + fine[i] * 0.0012 + speck[i] * 0.0004 - pit * 0.0085 - 0.005 * (1 - smooth(0, 0.014, e));
      height[i] = lerp(-0.0085 + speck[i] * 0.0008, top, face);
      rough[i] = 0.95;
    }
    return { occlusion: 1.1 };
  },

  /** Glazed facade tile, 300 x 200 mm, thin grey joints, every tile lying at a very slightly different angle. */
  tile_wall(s) {
    const { n, count, U, V, height, rough } = s;
    const m = masonry(n, U, V, bond(U, V, Math.round(U / 0.3), Math.round(V / 0.2), [0]));
    const tone = perId(m.count, 'tile/tone', -1, 1);
    const tu = perId(m.count, 'tile/tu', -1, 1);
    const tv = perId(m.count, 'tile/tv', -1, 1);
    const cloud = fbm(n, 6, 6, 5, 'tile/cloud', 0.6);
    const vein = fbm(n, 5, 5, 5, 'tile/vein', 0.55);
    const dirt = fbm(n, 4, 4, 4, 'tile/dirt');
    const run = streaks(s, 'tile/run', { count: 16, length: 0.6, width: 0.03 });
    const speck = grain(n, 'tile/speck');
    const glaze = rgb(0xe6e1d6);
    const shade = rgb(0xcdc3b0);
    const grout = rgb(0x8a8274);
    const grime = rgb(0x5c5343);
    const soft = 0.6 * s.du;
    for (let i = 0; i < count; i++) {
      const id = m.id[i];
      const e = Math.min(m.ju[i], m.jv[i]) - 0.0016;
      const face = smooth(-soft, soft, e);
      s.set(i, glaze, 1 + 0.035 * tone[id]);
      s.mix(i, shade, 0.4 * smooth(-0.1, 0.6, cloud[i]) + 0.3 * smooth(0.05, 0.0, Math.abs(vein[i])));
      const film = 0.12 + 0.3 * smooth(0, 0.6, dirt[i]) + 0.5 * run[i];
      s.mix(i, grime, film * 0.5 * (0.35 + 0.65 * (1 - smooth(0, 0.012, e))));
      s.mix(i, grout, (1 - face) * 0.95);
      height[i] = lerp(-0.0014, (tu[id] * m.lu[i] + tv[id] * m.lv[i]) * 0.0045 - 0.0006 * (1 - smooth(0, 0.002, e)), face);
      rough[i] = lerp(0.9, 0.13 + 0.35 * film + 0.01 * speck[i], face);
    }
    return { occlusion: 0.8 };
  },

  /** Khondalite ashlar of the great temples: tight joints, rounded arrises, bedding, iron stains, black crust from above. */
  stone_khondalite(s) {
    const { n, count, U, V, height, rough } = s;
    const m = templeAshlar(s, 'khondalite');
    const tone = perId(m.count, 'khon/tone');
    const hue = perId(m.count, 'khon/hue');
    const lie = perId(m.count, 'khon/lie', -1, 1);
    const lost = perId(m.count, 'khon/lost');
    const bed = fbm(n, 4, 22, 5, 'khon/bed', 0.62);
    const cloud = fbm(n, 4, 4, 6, 'khon/cloud', 0.6);
    const pock = fbm(n, 28, 24, 5, 'khon/pock', 0.68);
    const holes = cells(n, 76, 60, U, V, 'khon/holes', 0.95);
    const hr = perId(holes.count, 'khon/hr');
    const speck = grain(n, 'khon/speck');
    const run = streaks(s, 'khon/run', { count: 70, length: 0.9, width: 0.08, even: 0.7 });
    const crustF = fbm(n, 11, 9, 5, 'khon/crust', 0.6); // many small stains of one kind: the wall is 200 m long
    const zone = fbm(n, 3, 3, 3, 'khon/zone', 0.6);
    const buff = rgb(0xb9a07c);
    const brown = rgb(0xa58a66);
    const ash = rgb(0xaf9c7c);
    const rust = rgb(0x7c4a2c);
    const crust = rgb(0x40392f);
    const joint = rgb(0x3f3425);
    const lichen = rgb(0xb7b59b);
    const soft = 0.6 * s.du;
    for (let i = 0; i < count; i++) {
      const id = m.id[i];
      const r = 0.018 + 0.022 * lost[id];
      const e = rounded(m.ju[i], m.jv[i], r) - 0.0022 - 0.007 * smooth(0.2, 0.7, pock[i]);
      const face = smooth(-soft, soft, e);
      const h0 = hue[id];
      s.set(i, h0 < 0.55 ? buff : h0 < 0.82 ? brown : ash, 0.85 + 0.24 * tone[id] + 0.08 * speck[i] + 0.12 * bed[i]);
      s.mix(i, brown, 0.45 * smooth(-0.1, 0.6, cloud[i]));
      s.mix(i, rust, 0.24 * smooth(0.18, 0.6, bed[i] + 0.4 * cloud[i]));
      const weather = smooth(0.0, 0.55, pock[i] + 0.35 * lost[id] - 0.1);
      const p = hr[holes.id[i]];
      const hole = p < 0.3 ? smooth(0.003 + 0.022 * p, 0.001 + 0.006 * p, holes.f1[i] * (1 + 0.3 * pock[i])) * weather : 0;
      const black = clamp01(0.62 * run[i] + 0.5 * smooth(0.22, 0.6, crustF[i] + 0.12 * zone[i]));
      s.mix(i, crust, black * (0.55 + 0.25 * smooth(-0.3, 0.3, pock[i])));
      s.mix(i, lichen, 0.35 * smooth(0.36, 0.6, zone[i] * 0.5 - cloud[i] * 0.7));
      s.shade(i, 1 - 0.45 * hole);
      s.mix(i, joint, (1 - face) * 0.92);
      const arris = 0.011 * (1 - smooth(0, r + 0.008, e)) ** 2;
      const top = lie[id] * 0.003 + bed[i] * 0.0016 + cloud[i] * 0.003 - weather * 0.0035 * (0.5 + 0.5 * pock[i]) - hole * 0.007 - arris + speck[i] * 0.0004;
      height[i] = lerp(-0.017, top, face);
      rough[i] = 0.9 - 0.05 * black;
    }
    return { occlusion: 1.1 };
  },

  /**
   * Densely carved surface: ornament only, floral and geometric, in horizontal friezes 1.2 m high altogether. Eroded and
   * stained like the ashlar around it.
   */
  stone_carved(s) {
    const { n, count, U, V, height, rough } = s;
    const relief = new Float32Array(count);
    const wobbleU = fbm(n, 10, 10, 3, 'carved/wu');
    const wobbleV = fbm(n, 10, 10, 3, 'carved/wv');
    const bump = (d, w) => clamp01(1 - (d / w) ** 2); // rounded ridge
    for (let y = 0, i = 0; y < n; y++) {
      for (let x = 0; x < n; x++, i++) {
        const u = ((x + 0.5) / n) * U + wobbleU[i] * 0.0022;
        const v = (((((y + 0.5) / n) * V + wobbleV[i] * 0.0022) % V) + V) % V;
        relief[i] = carving(u, v, bump);
      }
    }
    const pock = fbm(n, 24, 24, 5, 'carved/pock', 0.68);
    const cloud = fbm(n, 4, 4, 5, 'carved/cloud', 0.6);
    const crustF = fbm(n, 10, 9, 5, 'carved/crust', 0.6);
    const run = streaks(s, 'carved/run', { count: 50, length: 0.6, width: 0.05, even: 0.7 });
    const speck = grain(n, 'carved/speck');
    const worn = blur(relief, n, Math.max(1, s.px(0.004)), 2);
    const deep = blur(relief, n, Math.max(2, s.px(0.03)), 2);
    const buff = rgb(0xb99b72);
    const brown = rgb(0x8d6c49);
    const crust = rgb(0x3d352b);
    for (let i = 0; i < count; i++) {
      const loss = smooth(-0.2, 0.7, cloud[i] + 0.5 * pock[i]);
      const r = lerp(relief[i], worn[i], 0.35 + 0.65 * loss);
      const hollow = clamp01((deep[i] - r) * 3.2 + 0.1);
      s.set(i, buff, 1 + 0.12 * pock[i] + 0.08 * speck[i]);
      s.mix(i, brown, 0.5 * smooth(-0.2, 0.6, cloud[i]));
      s.mix(i, crust, clamp01(0.6 * hollow + 0.45 * run[i] + 0.4 * smooth(0.2, 0.6, crustF[i])) * 0.8);
      height[i] = r * 0.021 + pock[i] * 0.0011 * (0.4 + loss) + speck[i] * 0.0003;
      rough[i] = 0.9;
    }
    return { occlusion: 1 };
  },

  /** Dark chlorite, smoothed by hands and oil: faint foliation, fine pale veins, soft sheen. */
  stone_chlorite(s) {
    const { n, count, height, rough } = s;
    const dir = strokesField(n, 'chlorite/dir', Math.PI / 2 - 0.35, 0.5);
    const flow = smear(grain(n, 'chlorite/grain'), n, dir, 26);
    const cloud = fbm(n, 4, 4, 5, 'chlorite/cloud', 0.55);
    const polish = fbm(n, 3, 3, 4, 'chlorite/polish');
    const speck = grain(n, 'chlorite/speck');
    const vein = cracks(n, 'chlorite/vein', { count: 7, length: 0.6, heading: Math.PI / 2 - 0.35, wander: 0.22, branch: 0.3, width: s.px(0.0011), step: 0.012 });
    const nick = cells(n, 34, 34, s.U, s.V, 'chlorite/nick', 0.95);
    const nr = perId(nick.count, 'chlorite/nr');
    const base = rgb(0x4e524e);
    const green = rgb(0x46524a);
    const pale = rgb(0x858a80);
    const dust = rgb(0x8c8474);
    for (let i = 0; i < count; i++) {
      s.set(i, base, 1 + 1.3 * flow[i] + 0.12 * cloud[i] + 0.06 * speck[i]);
      s.mix(i, green, 0.6 * smooth(-0.2, 0.5, cloud[i]));
      s.mix(i, pale, vein[i] * 0.22);
      const p = nr[nick.id[i]];
      const hole = p < 0.16 ? smooth(0.001 + 0.018 * p, 0.0005, nick.f1[i]) : 0;
      const dull = smooth(-0.3, 0.5, polish[i]);
      s.mix(i, dust, 0.1 * dull + 0.35 * hole);
      height[i] = cloud[i] * 0.0012 + flow[i] * 0.0012 - hole * 0.0016 + speck[i] * 0.00005;
      rough[i] = 0.36 + 0.22 * dull + 0.3 * hole + 0.25 * flow[i];
    }
    return { occlusion: 0.8 };
  },

  /**
   * Many coats of lime over ashlar: softened joints, brush ridges, grey rain streaks. The lime has come off in many small
   * flakes of the same size everywhere, because on a wall of 200 m every larger one is seen to repeat; what is large comes from
   * the macro map.
   */
  temple_limewash(s) {
    const { n, count, height, rough } = s;
    const m = templeAshlar(s, 'limewash');
    const lie = perId(m.count, 'lime/lie', -1, 1);
    const tone = perId(m.count, 'lime/tone', -1, 1);
    const speck = grain(n, 'lime/speck');
    const brush = smear(speck, n, strokesField(n, 'lime/brush', 0.2, 1.1), 20);
    const lump = fbm(n, 9, 8, 5, 'lime/lump', 0.58);
    const flake = fbm(n, 30, 26, 4, 'lime/flake', 0.62);
    const run = streaks(s, 'lime/run', { count: 70, length: 0.9, width: 0.05, even: 0.85 });
    const wide = streaks(s, 'lime/wide', { count: 24, length: 1.2, width: 0.22, even: 0.85 });
    const fibre = noise(n, 130, 4, 'lime/fibre');
    const hollow = fbm(n, 3, 3, 4, 'lime/hollow');
    const lime = rgb(0xf3eee1);
    const old = rgb(0xdccfae);
    const stone = rgb(0x9d8765);
    const grey = rgb(0x6c675b);
    const black = rgb(0x3b382f);
    const stoneShape = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const e = rounded(m.ju[i], m.jv[i], 0.03) - 0.002;
      stoneShape[i] = lie[m.id[i]] * 0.0035 - 0.0085 * (1 - smooth(0, 0.028, e)) ** 1.6;
    }
    const coated = blur(stoneShape, n, Math.max(1, s.px(0.006)), 2);
    for (let i = 0; i < count; i++) {
      const p = flake[i] + 0.1 * lump[i];
      const gone = smooth(0.58, 0.63, p); // to the stone
      const thin = smooth(0.34, 0.46, p) * (1 - gone); // to an older, yellower coat
      s.set(i, lime, 1 + 0.02 * tone[m.id[i]] + 0.14 * brush[i] + 0.03 * lump[i]);
      s.mix(i, old, thin * 0.42 + 0.08 * smooth(0, 0.6, hollow[i]));
      s.mix(i, stone, gone * 0.5);
      const joint = clamp01(-coated[i] * 95);
      const grime = clamp01((run[i] * 0.7 + wide[i] * 0.4) * (0.8 + 0.5 * fibre[i]) + 0.22 * joint);
      s.mix(i, grey, grime * 0.5);
      s.mix(i, black, grime * grime * 0.55);
      height[i] = lerp(coated[i], stoneShape[i], gone) + lump[i] * 0.0018 * (1 - gone) + brush[i] * 0.0016 * (1 - gone) + speck[i] * 0.00025 - gone * 0.0026 - thin * 0.0009;
      rough[i] = 0.92;
    }
    return { occlusion: 0.95 };
  },
};

/** Relief 0..1 of the carved friezes at (u, v) metres; period 1.2 m in both directions. */
function carving(u, v, bump) {
  const moulding = (at, half) => bump(v - at, half);
  const local = (period, shift = 0) => {
    const q = (u + shift) / period;
    return (q - Math.floor(q) - 0.5) * period; // offset from the middle of the repeat
  };
  // Lotus petals, 0 .. 0.18
  if (v < 0.18) {
    const petal = (shift, height, base) => {
      const x = Math.abs(local(0.1, shift));
      const t = v / height;
      if (t > 1) return 0;
      const half = 0.049 * Math.sqrt(Math.max(0, 1 - t ** 2.6));
      const e = half - x;
      return e <= 0 ? 0 : base * clamp01(e / 0.012) * (0.75 + 0.25 * clamp01(1 - e / 0.03)) + 0.12 * bump(x, 0.004);
    };
    return Math.max(petal(0.05, 0.172, 0.55), petal(0, 0.15, 0.85));
  }
  // Fillet, roll, fillet, .. 0.27
  if (v < 0.27) return Math.max(0.35, 0.95 * moulding(0.225, 0.028), v < 0.192 || v > 0.258 ? 0.7 : 0);
  // Vine scroll, .. 0.53
  if (v < 0.53) {
    const y = v - 0.4;
    const q = u / 0.3;
    const k = Math.floor(q);
    const x = (q - k - 0.5) * 0.3;
    const flip = k % 2 === 0 ? 1 : -1;
    const r = Math.hypot(x, y);
    const a = Math.atan2(y * flip, x);
    // The stem swings around each circle, then a spiral shoot curls into a rosette.
    const stem = bump(Math.abs(r - 0.112), 0.013) * (a * 1 > -2.6 ? 0.85 : 0.2);
    const spiral = r > 0.03 && r < 0.1 ? bump(Math.abs(((r - 0.03) / 0.032 - (a + Math.PI) / TAU + 4) % 1 - 0.5), 0.3) * 0.75 : 0;
    const rosette = r < 0.034 ? 0.6 + 0.4 * Math.abs(Math.cos(a * 3)) * clamp01((0.034 - r) / 0.01) : 0;
    const leaves = r > 0.1 ? 0.6 * bump(Math.abs(Math.sin(a * 5)), 0.62) * clamp01((0.15 - r) / 0.03) : 0;
    const border = Math.max(moulding(0.277, 0.009), moulding(0.523, 0.009)) * 0.8;
    return Math.max(stem, spiral, rosette, leaves, border);
  }
  // String of beads between fillets, .. 0.61
  if (v < 0.61) {
    const d = Math.hypot(local(0.03), v - 0.57);
    return Math.max(d < 0.0135 ? 0.45 + 0.55 * Math.sqrt(1 - (d / 0.0135) ** 2) : 0.15, v < 0.54 || v > 0.6 ? 0.75 : 0);
  }
  // Pilasters with stepped capitals; between them, panels of lozenges, .. 0.98
  if (v < 0.98) {
    const x = Math.abs(local(0.24));
    const t = (v - 0.61) / 0.37;
    const cap = t > 0.84 || t < 0.12 ? 0.014 : 0;
    if (x > 0.12 - 0.034 - cap) return 0.72 + 0.28 * clamp01((x - (0.086 - cap)) / 0.006) - 0.25 * bump(0.12 - x, 0.006);
    const frame = clamp01(1 - (0.086 - cap - x) / 0.01) * 0.5;
    const lozenge = Math.abs((((x / 0.05 + t * 7) % 1) + 1) % 1 - 0.5) + Math.abs((((x / 0.05 - t * 7) % 1) + 1) % 1 - 0.5);
    return Math.max(frame, 0.12 + 0.55 * clamp01((lozenge - 0.32) * 3));
  }
  // Overhanging drip moulding with a row of small plain arches, .. 1.12
  if (v < 1.12) {
    const t = (v - 0.98) / 0.14;
    const roll = Math.sqrt(Math.max(0, 1 - (t * 2 - 1) ** 2));
    const x = Math.abs(local(0.2));
    const arch = Math.hypot(x, (v - 1.005) * 0.9);
    return Math.max(0.25 + 0.6 * roll, arch < 0.062 ? 0.9 - 0.5 * clamp01((0.045 - arch) / 0.012) : 0);
  }
  // Dentils, .. 1.2
  return Math.abs(local(0.06)) < 0.019 ? 0.8 : 0.2;
}
