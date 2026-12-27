// Street and open-ground materials. Every recipe fills a Surface (heights in metres, linear colours) and returns options for
// Surface.finish(). Sizes are real ones: a 14 mm chipping is 14 mm whatever the texture size.
//
// The low, wide undulation in each recipe (one to two centimetres over a metre or more) is deliberate: the ground mesh
// itself is flat between terrain samples, so settled and uneven ground has to come from here.
//
// Nothing in here may be remarkable. A single crisp footprint, crack or stain comes back with every repeat and gives the
// texture away; such things are laid by the ground builder (cracks, patches) or come from the macro map (stains, shading.js).

import { Rng } from '../shared/rng.js';
import { blade, fleck, leaf } from './draw.js';
import { blur, cells, clamp01, cracks, fbm, grain, lerp, noise, perId, smear, smooth, warp } from './fields.js';
import { ashlar, bond, masonry, rounded } from './layouts.js';
import { rgb } from './surface.js';

const TAU = Math.PI * 2;

/**
 * Mean colour of the asphalt texture: old, dry, bleached by the sun, and warm, because dust sits in its pores. It reflects
 * 12 % of the light. Lighter than the shared key colour, because the vertex tints of the ground can only darken it.
 */
export const ASPHALT = 0x645d54;

/** Widths of the courses of `stone_paving` in metres, along v from 0. */
export const FLAGS = Object.freeze([0.3, 0.28, 0.32, 0.29, 0.31, 0.3, 0.27, 0.32, 0.3, 0.31]);

const triangle = (x) => Math.abs((((x % 1) + 1) % 1) * 4 - 2) - 1; // -1..1, period 1

/** Warped Voronoi borders: the polygonal network of tired asphalt or dried mud. Returns distance to a crack in metres. */
function mapCracking(n, U, V, across, seed, bend) {
  const c = cells(n, across, across, U, V, seed, 0.95);
  const wx = fbm(n, across, across, 3, `${seed}/wx`);
  const wy = fbm(n, across, across, 3, `${seed}/wy`);
  return warp(c.edge, n, wx, wy, (bend * n) / U);
}

/**
 * Old steps that have run full again: shallow hollows the size of a foot, in every direction and all alike, so that none is
 * recognised when the texture repeats. Returns height in units of their depth, with a low rim around them.
 */
function trodden(n, U, V, across, seed) {
  const c = cells(n, across, across, U, V, seed, 0.95);
  const turn = perId(c.count, `${seed}/turn`, 0, Math.PI);
  const deep = perId(c.count, `${seed}/deep`, 0.35, 1);
  const cos = turn.map(Math.cos);
  const sin = turn.map(Math.sin);
  const out = new Float32Array(n * n);
  for (let i = 0; i < out.length; i++) {
    const id = c.id[i];
    const [x, y] = [c.dx[i], c.dy[i]];
    const [p, q] = [(x * cos[id] + y * sin[id]) / 0.15, (y * cos[id] - x * sin[id]) / 0.075];
    const d = p * p + q * q;
    out[i] = d < 2.6 ? deep[id] * (0.3 * smooth(2.6, 1.3, d) - 1.3 * smooth(1.4, 0, d)) * smooth(0, 0.03, c.edge[i]) : 0;
  }
  return out;
}

/**
 * A step in loose sand along `angle`: a bowl, deepest under heel and ball, with slumped walls and a low ragged rim. It wipes out
 * what was there before, as steps do, so where many cross, their rims are cut to ridges. Lengths in metres, positions in samples.
 */
function step(s, ragged, x, y, angle, length, width, depth) {
  const { n, height } = s;
  const [c, d] = [Math.cos(angle), Math.sin(angle)];
  const [a, b] = [s.px(length / 2), s.px(width / 2)];
  const reach = (k) => Math.ceil(1.6 * Math.sqrt((a * k) ** 2 + b * b * (1 - k * k)));
  const [rx, ry] = [reach(c), reach(d)];
  for (let py = Math.floor(y) - ry; py <= y + ry; py++) {
    const row = (((py % n) + n) % n) * n;
    for (let px = Math.floor(x) - rx; px <= x + rx; px++) {
      const [qx, qy] = [px + 0.5 - x, py + 0.5 - y];
      const [p, q] = [(qx * c + qy * d) / a, (qy * c - qx * d) / b];
      if (p * p + q * q >= 2.4) continue;
      const i = row + (((px % n) + n) % n);
      const r = Math.sqrt(p * p + q * q) * (1 + 0.28 * ragged[i]);
      if (r >= 1.5) continue;
      const rim = 0.3 * depth;
      if (r < 1.06) {
        const arch = Math.max(0, 1 - ((p + 0.05) / 0.45) ** 2);
        const bowl = rim - (depth + rim) * (1 - r ** 1.6) * (1 - 0.3 * arch);
        height[i] += (Math.min(bowl, rim) - height[i]) * (r < 0.8 ? 1 : (1.06 - r) / 0.26);
      } else height[i] += (rim * (1.5 - r)) / 0.44 * 0.6;
    }
  }
}

/** Sand that many have crossed: old steps the wind has half filled, fresher ones over them, and two who went straight on. */
function walkedOver(s, seed) {
  const { n } = s;
  const rng = new Rng(seed);
  const ragged = fbm(n, 26, 26, 3, `${seed}/ragged`, 0.6);
  const anywhere = (count, low, high) => {
    for (let k = 0; k < count; k++) {
      const size = rng.range(0.8, 1.25);
      step(s, ragged, rng.float() * n, rng.float() * n, rng.float() * TAU, 0.28 * size, rng.range(0.15, 0.2) * size, rng.range(low, high));
    }
  };
  anywhere(330, 0.022, 0.04);
  s.height.set(blur(s.height, n, Math.max(1, s.px(0.014)), 2));
  anywhere(150, 0.022, 0.038);
  // Both walk on past the edge of the tile and come back where they started.
  for (const [du, dv, count] of [[1, 1, 6], [2, -1, 10]]) {
    const [x, y, along] = [rng.float() * n, rng.float() * n, Math.atan2(dv, du)];
    for (let k = 0; k < count; k++) {
      const [t, side] = [(k + rng.range(-0.06, 0.06)) / count, k % 2 ? 1 : -1];
      step(s, ragged, x + du * t * n - Math.sin(along) * side * s.px(0.075), y + dv * t * n + Math.cos(along) * side * s.px(0.075), along + side * rng.range(0.05, 0.22), 0.29, 0.15, rng.range(0.025, 0.035));
    }
  }
  s.height.set(blur(s.height, n, Math.max(1, s.px(0.007)), 2)); // sand does not stand upright
}

/**
 * Everything dry sand has in common, over a relief that is there already.
 * @param {number} streaky 0..1: how clearly wind and water have sorted its grains
 * @param {(i: number) => number} still 0..1: how much heavy grain has gathered in the hollows
 */
function sand(s, streaky, still) {
  const { n, count, height, rough } = s;
  const heap = fbm(n, 2, 2, 3, 'dune/heap', 0.45);
  const lump = fbm(n, 18, 18, 4, 'dune/lump', 0.6);
  const crumb = fbm(n, 110, 110, 2, 'dune/crumb', 0.9);
  const speck = grain(n, 'dune/speck');
  for (let i = 0; i < count; i++) height[i] += heap[i] * 0.016 + lump[i] * 0.004;
  const pale = rgb(0xd8be9e);
  const gold = rgb(0xbe9e79);
  const heavy = rgb(0x7d6950);
  // Dark, heavy grains (ilmenite, garnet) that wind and water have sorted into streaks.
  const sorted = fbm(n, 2, 7, 3, 'dune/sorted', 0.4);
  const mineral = rgb(0x5f564e);
  const smoothed = blur(height, n, Math.max(2, s.px(0.022)), 2);
  for (let i = 0; i < count; i++) {
    const low = clamp01((smoothed[i] - height[i]) * 160);
    height[i] += crumb[i] * 0.0008 + speck[i] * 0.0005;
    s.set(i, pale, 0.96 + 0.09 * speck[i] + 0.07 * crumb[i] + 0.05 * lump[i]);
    s.mix(i, gold, 0.35 + 0.35 * smooth(-0.4, 0.5, heap[i]) * 0.8);
    s.mix(i, heavy, low * (0.28 + 0.16 * still(i))); // deeper sand is damper as well
    s.mix(i, mineral, streaky * smooth(-0.05, 0.7, sorted[i]) * (0.13 + 0.25 * low) * (1 + 0.5 * speck[i]));
    rough[i] = 0.96;
  }
  const shells = [0xf1ece2, 0xe2c9bb, 0xcfc4b4, 0xf5e6d6, 0x9d8b80].map(rgb);
  const rng = new Rng('dune/shells');
  for (let k = 0; k < 240; k++) {
    const r = s.px(0.0014 + 0.0085 * rng.float() ** 5);
    fleck(s, rng.float() * n, rng.float() * n, r * rng.range(1, 1.9), r, rng.float() * TAU, 0.0012 + s.du * r * 0.3, rng.pick(shells), 0.5, rng.range(0.8, 1));
  }
  return { occlusion: 0.75 };
}

/** Old, dusty, fairly coarse bituminous surfacing: polished chippings in dark binder, dust in the hollows, crazed in places. */
function asphaltBase(s) {
  const { n, count, U, V, height, rough } = s;
  const stones = cells(n, 370, 370, U, V, 'asphalt/stones', 0.95); // one chipping in 11 mm, 5 to 12 mm large...
  const size = perId(stones.count, 'asphalt/size');
  const kind = perId(stones.count, 'asphalt/kind');
  const tone = perId(stones.count, 'asphalt/tone');
  const large = cells(n, 125, 125, U, V, 'asphalt/large', 0.95); // ...and here and there one of 13 to 15 mm
  const rare = perId(large.count, 'asphalt/rare');
  const wear = fbm(n, 3, 3, 4, 'asphalt/wear');
  const dust = fbm(n, 9, 9, 5, 'asphalt/dust', 0.62);
  const dip = fbm(n, 2, 2, 3, 'asphalt/dip', 0.35);
  const speck = grain(n, 'asphalt/speck');
  const net = mapCracking(n, U, V, 24, 'asphalt/net', 0.05);
  const tired = fbm(n, 2, 2, 3, 'asphalt/tired');

  // Stones and binder have come close to each other: the binder is oxidised, no longer black, and a film of it and of dust lies
  // on most stones. More contrast looks like terrazzo. And it is even: what varies over a metre is the work of the shader.
  const binder = rgb(0x585651);
  const grey = rgb(0x6c6a65);
  const pale = rgb(0x7c7872);
  const brown = rgb(0x786a5a);
  const sand = rgb(0xa08f72);
  const dirt = rgb(0x262421);
  const soft = 0.5 * s.du;
  for (let i = 0; i < count; i++) {
    const bare = wear[i] * 0.16 + 0.7; // share of chippings that have lost their film of binder
    const [id, big] = [stones.id[i], rare[large.id[i]] / 0.16];
    let [of, t, radius, from] = [kind[id] / bare, tone[id], 0.0025 + 0.0035 * size[id], stones.f1[i]];
    if (big < 1 && large.f1[i] < 0.0085) [of, t, radius, from] = [0.5, 0.3 + 0.5 * big, 0.0064 + 0.0011 * big, large.f1[i]];
    const shown = of < 1 ? smooth(radius + soft, radius - soft, from) : 0;

    s.set(i, binder, 1 + 0.12 * speck[i] + 0.05 * wear[i]);
    if (shown > 0) {
      const base = of < 0.17 ? brown : grey;
      const k = 0.9 + 0.2 * t;
      s.mix(i, [lerp(base[0], pale[0], t) * k, lerp(base[1], pale[1], t) * k, lerp(base[2], pale[2], t) * k], shown * 0.66);
    }
    const settled = smooth(-0.35, 0.55, dust[i]) * (0.6 - 0.2 * shown);
    s.mix(i, sand, settled * 0.2);

    let h = dip[i] * 0.004 + shown * (0.0004 + 0.13 * radius) + speck[i] * 0.0003;
    // Map cracking where the surface is tired, and faint. There are no single cracks here: they would come back with every
    // repeat, and the ground builder lays long ones.
    const line = 0.8 * smooth(0.18, 0.42, tired[i]) * smooth(0.0035 + soft, 0.0008, net[i]);
    if (line > 0.02) {
      const filled = smooth(-0.1, 0.35, dust[i]);
      s.mix(i, [lerp(dirt[0], sand[0], filled * 0.55), lerp(dirt[1], sand[1], filled * 0.55), lerp(dirt[2], sand[2], filled * 0.55)], line * 0.6);
      h -= line * 0.0035 * (1 - filled * 0.5);
    }
    height[i] = h;
    rough[i] = 0.93 - 0.16 * shown * (0.4 + 0.6 * smooth(-0.2, 0.5, wear[i])) + 0.03 * settled;
  }
  s.level(rgb(ASPHALT));
}

export const groundRecipes = {
  asphalt(s) {
    asphaltBase(s);
    return { occlusion: 0.8 };
  },

  /** Thermoplastic on the very same asphalt: where it has worn off, the surface below continues without a seam. */
  road_paint(s) {
    asphaltBase(s);
    const { n, count, height, rough } = s;
    const flake = fbm(n, 17, 17, 5, 'paint/flake', 0.66);
    const thin = fbm(n, 26, 26, 3, 'paint/thin');
    const grime = fbm(n, 4, 14, 4, 'paint/grime');
    const split = cracks(n, 'paint/split', { count: 26, length: 0.12, wander: 0.5, branch: 0.4, width: s.px(0.0016), step: 0.008 });
    const paint = rgb(0xf0eee4);
    const grey = rgb(0x8f8b80);
    for (let i = 0; i < count; i++) {
      const proud = height[i] * 90; // tyres rub the paint off the high stones first
      let left = smooth(-0.44, -0.26, flake[i] + 0.35 * thin[i] - 0.14 * proud);
      left *= 1 - 0.85 * split[i];
      const dirt = smooth(-0.15, 0.7, grime[i] + 0.3 * thin[i]);
      s.mix(i, [lerp(paint[0], grey[0], dirt * 0.45), lerp(paint[1], grey[1], dirt * 0.45), lerp(paint[2], grey[2], dirt * 0.45)], left * (0.93 - 0.18 * dirt));
      height[i] = height[i] * (1 - 0.45 * left) + left * 0.0022;
      rough[i] = lerp(rough[i], 0.62 + 0.2 * dirt, left);
    }
    return { occlusion: 0.8 };
  },

  /** Cement concrete lane, cast in 4 m panels: the sealed joint lies at u = 0, broom marks run across the lane (along v). */
  concrete_road(s) {
    const { n, count, U, V, height, rough } = s;
    const tone = fbm(n, 3, 3, 5, 'croad/tone', 0.58);
    const stain = fbm(n, 6, 6, 5, 'croad/stain', 0.62);
    const mid = fbm(n, 22, 22, 4, 'croad/mid', 0.6);
    const broom = noise(n, Math.min(n / 3, 330) | 0, 7, 'croad/broom');
    const broom2 = noise(n, 160, 5, 'croad/broom2');
    const speck = grain(n, 'croad/speck');
    const wear = fbm(n, 3, 3, 4, 'croad/wear');
    const dip = fbm(n, 2, 2, 3, 'croad/dip', 0.4);
    const stones = cells(n, 170, 170, U, V, 'croad/stones', 0.95);
    const st = perId(stones.count, 'croad/stone-tone');
    const pits = cells(n, 90, 90, U, V, 'croad/pits', 0.95);
    const pit = perId(pits.count, 'croad/pit');
    const edgeWander = noise(n, 5, 40, 'croad/joint');
    const soiled = fbm(n, 5, 24, 4, 'croad/soiled', 0.6);

    const cement = rgb(0xa8a49a);
    const lightC = rgb(0xc2beb2);
    const darkC = rgb(0x6f6a5f);
    const film = rgb(0x57513f);
    const seal = rgb(0x2b2926);
    const stoneA = rgb(0x7d776c);
    const stoneB = rgb(0xb9ae9b);
    const soft = 0.5 * s.du;
    for (let y = 0, i = 0; y < n; y++) {
      for (let x = 0; x < n; x++, i++) {
        const worn = smooth(-0.05, 0.5, wear[i]);
        s.set(i, cement, 1 + 0.13 * mid[i] + 0.07 * speck[i] + 0.09 * broom[i] * (1 - worn));
        s.mix(i, lightC, 0.42 * smooth(0.05, 0.7, tone[i]));
        s.mix(i, darkC, 0.26 * smooth(0.0, 0.75, -tone[i]));
        // The cement skin wears off in the middle of traffic and shows the aggregate, flush with the surface.
        const id = stones.id[i];
        const r = 0.0035 + 0.0055 * st[id];
        const shown = worn * smooth(r + soft, r - soft, stones.f1[i]);
        if (shown > 0) s.mix(i, st[(id * 7 + 3) % stones.count] > 0.5 ? stoneA : stoneB, shown * 0.6);
        // Thin film of dirt and algae in blotches with a harder rim, as standing water leaves them.
        const w = smooth(0.12, 0.62, stain[i]);
        const rim = Math.exp(-(((stain[i] - 0.16) / 0.035) ** 2));
        s.mix(i, film, 0.1 * w + 0.05 * rim);

        let h = dip[i] * 0.009 + mid[i] * 0.0006 + speck[i] * 0.0002;
        h += (broom[i] * 0.0007 + broom2[i] * 0.0004) * (1 - 0.85 * worn);
        h -= worn * 0.0008 * (1 - shown);
        const p = pit[pits.id[i]];
        if (p < 0.3) {
          const hole = smooth(0.002 + 0.006 * p, 0.0006, pits.f1[i]);
          h -= hole * 0.0022;
          s.shade(i, 1 - 0.45 * hole);
        }
        // Joint: a sawn groove, spalled in places, filled with bitumen and grit.
        const u = ((x + 0.5) / n) * U;
        const d = Math.abs((u < U / 2 ? u : u - U) + edgeWander[i] * 0.002);
        const spall = 0.0055 + 0.009 * smooth(0.25, 0.8, noiseAt(edgeWander, i, n)) + 0.004 * smooth(0.2, 0.7, mid[i]);
        const joint = smooth(spall + soft, spall - soft - 0.001, d);
        // Water and dirt collect along it: a dark, uneven seam of up to a hand's width.
        s.mix(i, film, 0.34 * smooth(0.02 + 0.13 * smooth(-0.3, 0.6, soiled[i]), 0, d));
        if (joint > 0) {
          s.mix(i, seal, joint * 0.9);
          h -= joint * 0.0055;
        }
        height[i] = h;
        rough[i] = 0.9 - 0.12 * worn + 0.04 * w - 0.15 * joint;
      }
    }
    return { occlusion: 0.9 };
  },

  /** Zigzag interlocking pavers, 225 x 112.5 mm, in stretcher bond along u. Coloured courses come from vertex tints. */
  paver(s) {
    const { n, count, U, V, height, rough } = s;
    const zu = new Float32Array(count);
    const zv = new Float32Array(count);
    const jitterU = noise(n, 12, 12, 'paver/ju');
    const jitterV = noise(n, 12, 12, 'paver/jv');
    for (let y = 0, i = 0; y < n; y++) {
      const v = ((y + 0.5) / n) * V;
      for (let x = 0; x < n; x++, i++) {
        const u = ((x + 0.5) / n) * U;
        zu[i] = triangle(v / 0.1125) * 0.0105 + jitterU[i] * 0.002;
        zv[i] = triangle(u / 0.1125 + 0.25) * 0.0115 + jitterV[i] * 0.002;
      }
    }
    const m = masonry(n, U, V, bond(U, V, 8, 16, [0, 0.5]), { du: zu, dv: zv, amount: 1 });
    const tone = perId(m.count, 'paver/tone');
    const sink = perId(m.count, 'paver/sink');
    const tiltU = perId(m.count, 'paver/tu', -1, 1);
    const tiltV = perId(m.count, 'paver/tv', -1, 1);
    const dirt = fbm(n, 6, 6, 4, 'paver/dirt', 0.6);
    const fine = fbm(n, 60, 60, 3, 'paver/fine', 0.7);
    const speck = grain(n, 'paver/speck');
    const chip = fbm(n, 30, 30, 3, 'paver/chip');
    const dip = fbm(n, 2, 2, 2, 'paver/dip');
    const grey = rgb(0xaaa399);
    const sand = rgb(0x86765c);
    const moss = rgb(0x4d4d36);
    const film = rgb(0x6d6353);
    const soft = 0.6 * s.du;
    for (let i = 0; i < count; i++) {
      const id = m.id[i];
      const e = rounded(m.ju[i], m.jv[i], 0.006) - 0.0022 - 0.003 * smooth(0.35, 0.75, chip[i]);
      const block = smooth(-soft, soft, e);
      s.set(i, grey, 0.84 + 0.3 * tone[id] + 0.12 * fine[i] + 0.1 * speck[i]);
      // Dirt creeps in from the joints and lies in the low places.
      const edge = 1 - smooth(0.002, 0.02, e);
      const grime = clamp01(0.2 + 0.5 * smooth(-0.4, 0.7, dirt[i]) + 0.25 * sink[id]);
      s.mix(i, film, (0.2 + 0.4 * edge) * grime);
      const green = smooth(0.25, 0.6, dirt[i]);
      s.mix(i, [lerp(sand[0], moss[0], green), lerp(sand[1], moss[1], green), lerp(sand[2], moss[2], green)], (1 - block) * 0.95);
      const settle = sink[id] * 0.0028;
      const bevel = smooth(0, 0.005, e);
      const top = -settle + (tiltU[id] * m.lu[i] + tiltV[id] * m.lv[i]) * 0.02 + fine[i] * 0.0003 + speck[i] * 0.00025 - (1 - bevel) * 0.002;
      height[i] = dip[i] * 0.009 + lerp(-0.0065 + speck[i] * 0.0006, top, block);
      rough[i] = 0.88 + 0.06 * (1 - block) - 0.05 * smooth(0, 0.6, -dirt[i]);
    }
    return { occlusion: 1.1 };
  },

  /**
   * Large sawn and hand-dressed flags of sandstone in courses of different width, arrises worn round. Most slabs are buff with
   * a touch of red, every fourth is redder, every fifth grey.
   */
  stone_paving(s) {
    const { n, count, U, V, height, rough } = s;
    const wu = fbm(n, 14, 14, 3, 'flags/wu');
    const wv = fbm(n, 14, 14, 3, 'flags/wv');
    const m = masonry(n, U, V, ashlar(U, FLAGS, 0.3, 0.6, 'flags'), { du: wu, dv: wv, amount: 0.004 });
    const tone = perId(m.count, 'flags/tone');
    const hue = perId(m.count, 'flags/hue');
    const dress = perId(m.count, 'flags/dress');
    const lie = perId(m.count, 'flags/lie', -1, 1);
    const tiltU = perId(m.count, 'flags/tu', -1, 1);
    const tiltV = perId(m.count, 'flags/tv', -1, 1);
    const bed = fbm(n, 6, 34, 5, 'flags/bed', 0.62); // foliation of the stone, along u
    const bed2 = fbm(n, 34, 6, 5, 'flags/bed2', 0.62); // and along v for slabs cut the other way
    const cloud = fbm(n, 5, 5, 5, 'flags/cloud', 0.6);
    const dirt = fbm(n, 3, 3, 4, 'flags/dirt');
    const worn = fbm(n, 2, 2, 4, 'flags/worn', 0.6);
    const peck = cells(n, 190, 190, U, V, 'flags/peck', 0.9);
    const garnet = cells(n, 120, 120, U, V, 'flags/garnet', 0.95);
    const g = perId(garnet.count, 'flags/g');
    const speck = grain(n, 'flags/speck');
    const crack = cracks(n, 'flags/cracks', { count: 3, length: 0.3, wander: 0.3, branch: 0.2, width: s.px(0.0014), step: 0.01 });
    const dip = fbm(n, 2, 2, 2, 'flags/dip');
    const pink = rgb(0x8b7d76);
    const rose = rgb(0x8c7a71);
    const ash = rgb(0x837b75);
    const rust = rgb(0x6d5449);
    const dark = rgb(0x4d4741);
    const fill = rgb(0x73685c);
    const soft = 0.6 * s.du;
    for (let i = 0; i < count; i++) {
      const id = m.id[i];
      const k = hue[id];
      const grainLine = dress[id] > 0.5 ? bed[i] : bed2[i];
      const e = rounded(m.ju[i], m.jv[i], 0.012 + 0.016 * tone[id]) - 0.003;
      const block = smooth(-soft, soft, e);
      s.set(i, k < 0.45 ? pink : k < 0.68 ? rose : ash, 0.9 + 0.19 * tone[id]);
      // Feet have rubbed the pink off in places and left the grey of soles and dust.
      s.mix(i, ash, 0.6 * smooth(-0.15, 0.35, worn[i]));
      s.mix(i, rust, 0.22 * smooth(0.2, 0.75, grainLine));
      s.shade(i, 1 + 0.1 * grainLine + 0.12 * cloud[i] + 0.08 * speck[i]);
      const gr = g[garnet.id[i]];
      if (gr < 0.35) s.mix(i, rust, 0.5 * smooth(0.0045 * gr * 2.8 + soft, 0.0045 * gr * 2.8 - soft, garnet.f1[i]));
      const foot = smooth(0.1, 0.55, dirt[i]);
      const nearJoint = 1 - smooth(0.002, 0.05, e);
      s.mix(i, dark, (0.1 + 0.24 * nearJoint) * (0.3 + 0.7 * foot));
      // Dust lies in the joints and creeps over the edges of the stones that lie lower.
      s.mix(i, fill, 0.55 * nearJoint * smooth(-0.2, 0.4, dirt[i] + 0.5 * lie[id]));
      if (crack[i] > 0.02) s.mix(i, dark, crack[i] * 0.8);
      s.mix(i, [fill[0] * (1 + 0.2 * speck[i]), fill[1] * (1 + 0.2 * speck[i]), fill[2] * (1 + 0.2 * speck[i])], 1 - block);
      // Hand-dressed slabs keep their pecking; the others are worn smooth, most of all in the middle.
      const rugged = dress[id] > 0.78 ? 0.45 : 0.15;
      const pecks = smooth(0.0075, 0.001, peck.f1[i]) * rugged;
      const arris = 0.0022 * (1 - smooth(0, 0.014 + 0.012 * tone[id], e));
      const top = lie[id] * 0.0014 + (tiltU[id] * m.lu[i] + tiltV[id] * m.lv[i]) * 0.006 - pecks * 0.0011 + grainLine * 0.0007 + cloud[i] * 0.0016 - arris - crack[i] * 0.002;
      height[i] = dip[i] * 0.006 + lerp(-0.0045 + speck[i] * 0.0006, top, block);
      rough[i] = lerp(0.95, 0.74 + 0.12 * rugged + 0.1 * foot, block);
    }
    return { occlusion: 1 };
  },

  /**
   * Precast kerb: one stone is 1 m long (joint at u = 0). v = 0 is the arris: the face lies below it (negative v), the top
   * above it, whatever the kerb height, so chips always sit on the edge. Painted; the paint is worn to concrete in places.
   */
  kerb(s) {
    const { n, U, V, height, rough } = s;
    // Three stones of 1 m, so that not every stone of a street looks the same.
    const stones = Math.round(U);
    const own = perId(stones, 'kerb/stone', 0.84, 1.06);
    const tone = fbm(n, 4 * stones, 2, 5, 'kerb/tone', 0.6);
    const mid = fbm(n, 24 * stones, 12, 4, 'kerb/mid', 0.6);
    const wear = fbm(n, 8 * stones, 4, 5, 'kerb/wear', 0.6);
    const speck = grain(n, 'kerb/speck');
    const pits = cells(n, 60 * stones, 30, U, V, 'kerb/pits', 0.95);
    const pit = perId(pits.count, 'kerb/pit');
    const paint = rgb(0xe3e0d6);
    const bare = rgb(0x99948a);
    const dirt = rgb(0x5f574a);
    const soft = 0.6 * s.du;
    for (let y = 0, i = 0; y < n; y++) {
      const v = ((y + 0.5) / n) * V;
      const arris = Math.min(v, V - v);
      const face = v > V / 2; // below the arris
      for (let x = 0; x < n; x++, i++) {
        const u = ((x + 0.5) / n) * U;
        const joint = Math.abs(((u + 0.5) % 1) - 0.5) + mid[i] * 0.0012;
        const chip = smooth(0.26, 0.6, wear[i] + 0.55 * smooth(0.03, 0, arris) + 0.25 * smooth(0.02, 0, joint) - 0.1);
        s.set(i, paint, own[Math.floor(u) % stones] * (1 + 0.06 * tone[i] + 0.05 * speck[i]));
        s.mix(i, bare, chip * 0.9);
        // Splashed dirt rises from the gutter on the face, foot traffic greys the top.
        const splash = face ? smooth(0.02, 0.2, arris) : 0.28;
        s.mix(i, dirt, splash * (0.32 + 0.32 * smooth(-0.3, 0.5, tone[i])));
        let h = mid[i] * 0.0006 + speck[i] * 0.00022 - chip * (0.0008 + 0.0022 * smooth(0.02, 0, arris));
        const p = pit[pits.id[i]];
        if (p < 0.35) {
          const hole = smooth(0.001 + 0.0055 * p, 0.0004, pits.f1[i]);
          h -= hole * 0.0018;
          s.shade(i, 1 - 0.4 * hole);
        }
        const gap = smooth(0.0045 + soft, 0.0045 - soft, joint);
        s.mix(i, dirt, gap * 0.9);
        s.shade(i, 1 - 0.45 * gap);
        height[i] = h - gap * 0.007;
        rough[i] = 0.78 + 0.14 * chip + 0.05 * splash;
      }
    }
    return { occlusion: 0.7 };
  },

  /** Trodden sandy soil: crusted, slightly cracked, with half-buried gravel, crumbs and bits of straw. */
  earth(s) {
    const { n, count, U, V, height, rough } = s;
    const tone = fbm(n, 5, 5, 6, 'earth/tone', 0.62);
    const damp = fbm(n, 2, 2, 4, 'earth/damp');
    const lump = fbm(n, 9, 9, 5, 'earth/lump', 0.62);
    const crumb = fbm(n, 90, 90, 3, 'earth/crumb', 0.8);
    const speck = grain(n, 'earth/speck');
    const crust = mapCracking(n, U, V, 34, 'earth/crust', 0.05);
    const firm = fbm(n, 3, 3, 3, 'earth/firm');
    const steps = trodden(n, U, V, 11, 'earth/steps');
    const sandy = rgb(0xc4ab84);
    const ochre = rgb(0xa9875e);
    const wet = rgb(0x7d674a);
    const soft = 0.5 * s.du;
    for (let i = 0; i < count; i++) {
      const loose = smooth(-0.1, 0.45, firm[i]);
      s.set(i, sandy, 0.96 + 0.1 * lump[i] + 0.1 * speck[i] + 0.1 * crumb[i]);
      s.mix(i, ochre, 0.55 * smooth(-0.25, 0.55, -tone[i]));
      s.mix(i, wet, 0.2 * smooth(0.15, 0.6, damp[i]) + 0.3 * smooth(0.12, 0.5, -lump[i]));
      const line = (1 - loose) * smooth(0.0028 + soft, 0.0006, crust[i]);
      s.mix(i, wet, line * 0.55);
      height[i] = tone[i] * 0.012 + lump[i] * 0.0055 + steps[i] * 0.0035 * loose + crumb[i] * 0.0011 * (0.6 + loose) + speck[i] * 0.0005 - line * 0.0024;
      rough[i] = 0.96 - 0.06 * smooth(0.15, 0.6, damp[i]);
    }
    // Gravel, crumbs of brick and concrete, and dry plant bits.
    const rng = new Rng('earth/things');
    const stones = [0x958a78, 0x7a6f5f, 0xa39780, 0x95694f, 0xb0a48e].map(rgb);
    for (let k = 0; k < 1700; k++) {
      const r = s.px(0.0022 + 0.011 * rng.float() ** 4);
      fleck(s, rng.float() * n, rng.float() * n, r * rng.range(1, 1.6), r, rng.float() * TAU, s.du * r * rng.range(0.35, 0.8), rng.pick(stones), 0.85, rng.range(0.75, 1.2));
    }
    // Broken brick, stones that stick out of the soil, and dry leaves, whole and in pieces.
    const lumps = [0x8d5a43, 0x7b7264, 0x968c7c, 0x6a6257, 0x9c6b50].map(rgb);
    for (let k = 0; k < 150; k++) {
      const r = s.px(0.007 + 0.014 * rng.float() ** 2.5);
      fleck(s, rng.float() * n, rng.float() * n, r * rng.range(1, 1.7), r, rng.float() * TAU, s.du * r * rng.range(0.4, 0.7), rng.pick(lumps), 0.9, rng.range(0.7, 1.1));
    }
    const dead = [0x6f5335, 0x57432f, 0x8a6d43, 0x7b7347].map(rgb);
    for (let k = 0; k < 74; k++) {
      const [x, y, l] = [rng.float() * n, rng.float() * n, s.px(rng.range(0.022, 0.085))];
      const z = height[Math.floor(y) * n + Math.floor(x)] + 0.003;
      leaf(s, x, y, rng.float() * TAU, l, l * rng.range(0.34, 0.6), { z, lift: rng.range(-0.002, 0.005), color: rng.pick(dead), rough: 0.8, tip: rng.range(0.36, 0.62), curl: rng.range(-0.2, 0.2), cover: false });
    }
    const straw = [0x9c8354, 0x6d5a3a, 0xbca46e].map(rgb);
    for (let k = 0; k < 260; k++) {
      const [x, y, a, l] = [rng.float() * n, rng.float() * n, rng.float() * TAU, s.px(rng.range(0.012, 0.06))];
      const z = height[(Math.floor(y) % n) * n + (Math.floor(x) % n)] + 0.004;
      blade(s, x, y, x + Math.cos(a) * l, y + Math.sin(a) * l, s.px(0.0014), s.px(0.0008), z, z, rng.pick(straw), { thick: 0.0008, rough: 0.8 });
    }
    return { occlusion: 0.9 };
  },

  /** Dry beach sand where people walk: prints over prints, slumped and shallow, until nothing level is left. No ripples. */
  sand_dry(s) {
    walkedOver(s, 'dune/prints');
    return sand(s, 0.4, () => 0.7);
  },

  /** The same sand where few people come: ripples of the wind about 11 cm apart, and here and there an old step. */
  sand_rippled(s) {
    const { n, U, V, height } = s;
    const bend = fbm(n, 3, 3, 4, 'dune/bend', 0.5);
    const calm = fbm(n, 3, 3, 3, 'dune/calm');
    const steps = trodden(n, U, V, 8, 'dune/steps2');
    for (let y = 0, i = 0; y < n; y++) {
      for (let x = 0; x < n; x++, i++) {
        const phase = TAU * ((26 * (y + 0.5)) / n + (3 * (x + 0.5)) / n + 1.5 * bend[i]);
        const wave = Math.sin(phase + 0.45 * Math.sin(phase)) + 0.18 * Math.sin(2 * phase + 0.9);
        const strong = 0.35 + 0.65 * smooth(-0.35, 0.35, calm[i]);
        height[i] = wave * 0.0034 * strong + steps[i] * 0.008 * (1.05 - strong);
      }
    }
    return sand(s, 1, (i) => smooth(0, 0.5, calm[i]));
  },

  /** Foreshore between two waves: firm, dark, nearly smooth, drying in patches; faint swash lines run along u. */
  sand_wet(s) {
    const { n, count, height, rough } = s;
    const film = fbm(n, 3, 5, 5, 'shore/film', 0.55);
    const slack = fbm(n, 2, 3, 3, 'shore/slack', 0.45);
    const lump = fbm(n, 16, 22, 4, 'shore/lump', 0.6);
    const rills = fbm(n, 14, 60, 3, 'shore/rills', 0.6);
    const speck = grain(n, 'shore/speck');
    const wander = fbm(n, 3, 1, 4, 'shore/wander', 0.5);
    const dark = rgb(0x8a7452);
    const mid = rgb(0xa8916a);
    const dry = rgb(0xc2ab80);
    const heavy = rgb(0x5f4c36);
    const foam = rgb(0xd6cfbd);
    const lines = [0.17, 0.44, 0.83];
    for (let y = 0, i = 0; y < n; y++) {
      const v = (y + 0.5) / n;
      for (let x = 0; x < n; x++, i++) {
        const dryness = smooth(0.1, 0.6, film[i]);
        s.set(i, mid, 1 + 0.06 * lump[i] + 0.05 * speck[i]);
        s.mix(i, dark, 0.75 * smooth(-0.1, 0.5, -film[i]));
        s.mix(i, dry, 0.7 * dryness);
        s.mix(i, heavy, 0.25 * smooth(0.25, 0.7, rills[i]));
        let h = slack[i] * 0.011 + lump[i] * 0.0013 + rills[i] * 0.0009 + speck[i] * (0.0001 + 0.0002 * dryness);
        // The edge of each spent wave leaves a thin raised line of fine debris and dried foam.
        for (let k = 0; k < 3; k++) {
          let d = v - lines[k] - 0.075 * wander[i] * (k === 1 ? -1 : 1);
          d -= Math.round(d);
          const line = Math.exp(-((d / 0.0016) ** 2)) * smooth(-0.35, 0.25, lump[i]);
          if (line > 0.01) {
            s.mix(i, foam, line * 0.22);
            h += line * 0.0008;
          }
        }
        height[i] = h;
        rough[i] = 0.34 + 0.4 * dryness + 0.1 * smooth(-0.4, 0.4, lump[i]);
      }
    }
    const rng = new Rng('shore/things');
    const holes = rgb(0x4d3f2d);
    for (let k = 0; k < 150; k++) {
      const r = s.px(rng.range(0.0012, 0.0034));
      fleck(s, rng.float() * n, rng.float() * n, r, r, 0, -0.003, holes, 0.6);
    }
    const shells = [0xeee8dc, 0xd9b9a8, 0xb9aa98].map(rgb);
    for (let k = 0; k < 90; k++) {
      const r = s.px(0.0014 + 0.008 * rng.float() ** 4);
      fleck(s, rng.float() * n, rng.float() * n, r * rng.range(1, 1.8), r, rng.float() * TAU, 0.0015, rng.pick(shells), 0.3);
    }
    return { occlusion: 0.7 };
  },

  /**
   * Short grass seen from above: a mat of fine blades that lie in all directions, thin in places. The relief is low; what one
   * sees of a lawn while standing is its colour: greener and yellower patches, cushions of clover, dry tips.
   */
  grass(s) {
    const { n, count, height, rough } = s;
    const speck = grain(n, 'grass/speck');
    const cover = fbm(n, 3, 3, 5, 'grass/cover', 0.62);
    const hue = fbm(n, 6, 6, 4, 'grass/hue', 0.6);
    const lie = fbm(n, 20, 20, 2, 'grass/lie');
    for (let i = 0; i < count; i++) lie[i] *= 6;
    const mat = smear(speck, n, lie, s.px(0.011)); // blades too deep down to be seen one by one
    const soil = rgb(0x786c4e);
    const deep = rgb(0x454f27);
    const green = rgb(0x73803f);
    const yellow = rgb(0x969157);
    for (let i = 0; i < count; i++) {
      const lit = clamp01(0.5 + 1.5 * mat[i]);
      const y = smooth(-0.5, 0.6, -hue[i]);
      s.set(i, deep, 1);
      s.mix(i, [lerp(green[0], yellow[0], y), lerp(green[1], yellow[1], y), lerp(green[2], yellow[2], y)], lit);
      s.mix(i, soil, 0.7 * smooth(0.2, 0.6, -cover[i] - 0.5 * mat[i]));
      height[i] = cover[i] * 0.003 + mat[i] * 0.004 - 0.005;
      rough[i] = 0.9;
    }
    const rng = new Rng('grass/blades');
    const greens = [0x6a7b3c, 0x7a8743, 0x5b6d35, 0x8a9150].map(rgb);
    const straws = [0xa99c64, 0x9a8d59, 0xb9ae7a, 0x8b8152].map(rgb);
    const spread = s.px(0.022);
    const TUFTS = 2300;
    for (let k = 0; k < TUFTS; k++) {
      const [cx, cy] = [rng.float() * n, rng.float() * n];
      const at = Math.floor(cy) * n + Math.floor(cx);
      if (cover[at] < -0.25 && rng.chance(0.7)) continue;
      const dry = clamp01(0.22 - 0.45 * hue[at] + rng.range(-0.2, 0.2));
      const lean = rng.float() * TAU;
      const upper = k / TUFTS; // later tufts lie on top and catch more light
      const own = 0.8 + 0.25 * upper + 0.18 * hue[at] + rng.range(-0.1, 0.1);
      for (let j = 0; j < 9; j++) {
        const a = lean + rng.gaussian(0, 1.3);
        const length = s.px(rng.range(0.014, 0.046));
        const x = cx + rng.gaussian(0, 0.5) * spread;
        const y = cy + rng.gaussian(0, 0.5) * spread;
        const z = 0.0015 + 0.004 * upper + rng.range(0, 0.003);
        const base = rng.chance(dry) ? rng.pick(straws) : rng.pick(greens);
        const k2 = own * rng.range(0.85, 1.15);
        const w = s.px(rng.range(0.0006, 0.0012));
        blade(s, x, y, x + Math.cos(a) * length, y + Math.sin(a) * length, w, w * 0.3, z * 0.5, z, [base[0] * k2, base[1] * k2, base[2] * k2], { thick: 0.0006, rough: 0.78, root: 0.55 });
      }
    }
    // Clover and other low weeds in cushions a hand wide.
    const herb = [0x5a6a36, 0x66763d, 0x526030].map(rgb);
    for (let k = 0; k < 14; k++) {
      const [cx, cy, r] = [rng.float() * n, rng.float() * n, s.px(rng.range(0.03, 0.08))];
      for (let j = 0, all = 50 + rng.int(0, 60); j < all; j++) {
        const [a, d] = [rng.float() * TAU, Math.sqrt(rng.float()) * r];
        const l = s.px(rng.range(0.006, 0.013));
        fleck(s, cx + Math.cos(a) * d, cy + Math.sin(a) * d, l * 0.55, l * 0.4, rng.float() * TAU, 0.0012, rng.pick(herb), 0.7, rng.range(0.8, 1.2));
      }
    }
    return { occlusion: 0.65, relief: 0.35 };
  },

  /** Track ballast: angular crushed stone of 40 to 60 mm in two overlapping layers, dusted with rust and oil. */
  rail_ballast(s) {
    const { n, count, U, V, height, rough } = s;
    const layers = [0, 1].map((k) => {
      const c = cells(n, 34, 34, U, V, `ballast/${k}`, 0.95);
      return { ...c, tone: perId(c.count, `ballast/t${k}`), gx: perId(c.count, `ballast/x${k}`, -1, 1), gy: perId(c.count, `ballast/y${k}`, -1, 1), up: perId(c.count, `ballast/u${k}`), hue: perId(c.count, `ballast/h${k}`) };
    });
    const facet = cells(n, 95, 95, U, V, 'ballast/facet', 0.95);
    const fx = perId(facet.count, 'ballast/fx', -1, 1);
    const fy = perId(facet.count, 'ballast/fy', -1, 1);
    const rust = fbm(n, 3, 3, 4, 'ballast/rust');
    const speck = grain(n, 'ballast/speck');
    const grey = rgb(0x8f8a82);
    const blue = rgb(0x6e6d6b);
    const tan = rgb(0x96836a);
    const iron = rgb(0x7a4e33);
    const deep = rgb(0x2f2a25);
    for (let i = 0; i < count; i++) {
      let best = -1;
      let pick = null;
      let pickEdge = 0;
      for (let k = 0; k < 2; k++) {
        const c = layers[k];
        const id = c.id[i];
        const size = 0.7 + 0.3 * c.up[id];
        const e = c.edge[i] - 0.0025 - 0.006 * (1 - size);
        const z = (k === 1 ? 0.012 : 0) + 0.016 * c.up[id] + (c.gx[id] * c.dx[i] + c.gy[id] * c.dy[i]) * 0.45 - 0.034 * (1 - smooth(-0.002, 0.012, e)) - (k === 1 && c.hue[id] < 0.35 ? 1 : 0);
        if (z > best || !pick) {
          best = z;
          pick = c;
          pickEdge = e;
        }
      }
      const id = pick.id[i];
      const f = facet.id[i];
      const chipped = (fx[f] * facet.dx[i] + fy[f] * facet.dy[i]) * 0.3;
      height[i] = best + chipped + speck[i] * 0.0004;
      const face = smooth(-0.001, 0.007, pickEdge);
      s.set(i, pick.hue[id] < 0.55 ? grey : pick.hue[id] < 0.82 ? blue : tan, (0.62 + 0.62 * pick.tone[id]) * (1 + 0.08 * speck[i] + 1.4 * chipped / 0.01 * 0.05));
      s.mix(i, iron, 0.42 * smooth(-0.15, 0.55, rust[i]));
      s.mix(i, deep, (1 - face) * 0.8);
      rough[i] = 0.9;
    }
    return { occlusion: 1.2 };
  },
};

/** Neighbouring value half a tile away: a second, unrelated reading of the same field. */
const noiseAt = (field, i, n) => field[(i + n * (n >> 1)) % field.length];
