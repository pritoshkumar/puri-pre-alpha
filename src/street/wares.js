// Puts goods together from single pieces (wares_models.js): what lies on a table, a cart or a cloth, and what stands in front of a
// shop. Number, order, turn, colour and size of the pieces are drawn anew every time, so that no two places look alike.
// All MODELLED: what is sold where is not known. Goods for the temple are flowers, lamps and incense, never an image.

import { WARES } from './wares_models.js';

/** @typedef {[proto: string, x: number, z: number, yaw: number, tint?: number, up?: number, size?: number]} Item */

const ORANGE = [0xdf8a26, 0xe39433, 0xd97f1f];
const FRUIT = [...ORANGE, 0xb8392a, 0xa93226, 0xa6b857, 0x97ab49, 0xd9a93b, 0xd8b53f, 0x57336b];
const VEGETABLES = [0xb5432c, 0xc0412b, 0xa98b5b, 0xb79a68, 0x54305c, 0x4f7a31, 0x5f8b3a, 0x7f9c3f, 0xe3dfd0, 0xc9772a, 0x8a2f3a];
const GRAIN = [0xe6dcc0, 0xc98f45, 0xb5562c, 0xd9b04a, 0x9a7a48, 0xe9e2cf, 0x8c5a2c];
const PETALS = [0xe08a1c, 0xe9b32c, 0xf0e7d6, 0xd9731a, 0xb23a48];
const LEAVES = [0x54793a, 0x6b8f3a];
const NUTS = [0x7f9a3f, 0x6f8c38, 0x93a94c, 0x86a045, 0xa89a4a];
const TOYS = [0xffffff, 0xf2e2d8, 0xe0e8f2];
const CLOTH = [0xffffff, 0xe8b4a0, 0xf0d898, 0xa8c4d8, 0xc0d8b0, 0xd8a8c0, 0xb8a8d0];
const CRATE = [0xc23b2e, 0x2f6fb0, 0xe0a92e, 0x3f8a55, 0xb0522c, 0x8f3630, 0x5a6b7a, 0x4a5f8f];
const CARD = [0xb08a5a, 0xa27c4e, 0xbe9a6c, 0xc9b08a, 0x98744a];
const JUTE = [0xb59a6a, 0xa88c5c, 0xc2a877, 0xd8d3c4, 0xcfc9b8, 0xe0dccd];
const DRUM = [0x2c5fa6, 0x2f69b4, 0x34558a, 0x3f5f56, 0x23262a, 0x7a3b34, 0x4a6f9a];
const PAIL = [0xc2423a, 0x2f69b4, 0x3f8a55, 0xd9a233, 0x9b9fa1, 0x6e4a7a, 0xd8d4c8];
const OIL = [0xe3ddc8, 0xd8c070, 0xc9ccca, 0x4f7a9a, 0xe0d8b4];
const POT = [0x2f69b4, 0xc2423a, 0x3f8a55, 0xd86a9a, 0xe0a92e, 0xb0623e, 0x9d5436, 0xaeb2b4];
const BRASS = [0xc9a04e, 0xb98d3e, 0xd0ac62, 0xaeb2b4];
const TIN = [0xb9bcba, 0xc4b27a, 0xa9adab, 0xd9b03a, 0x8f9a9e, 0xb4452f];
const STOOL = [0xb5342f, 0x2f66b0, 0xe6e2d8, 0x3f8a55, 0x8c5a35, 0xd9a233];
const ROPE = [0xd9b03a, 0x3f76b0, 0x3f8a55, 0xc2ad7c, 0xb59a6a, 0xd8d4c8, 0xc2563a];
const ICE = [0xc0c6c8, 0xb23a30, 0x2f5f9a, 0xdfe2e0, 0x9fb4bf];

/** What a half metre of table shows, by what is sold: [piece, colours, weight]. */
const ON_TABLE = {
  fruit: [['heap', FRUIT, 5], ['tray', FRUIT, 3], ['hands', null, 3]],
  vegetables: [['heap', VEGETABLES, 6], ['tray', VEGETABLES, 4], ['sack_small', VEGETABLES, 0]],
  flowers: [['blooms', null, 5], ['tray', PETALS, 5], ['heap', LEAVES, 1]],
  puja: [['blooms', null, 3], ['packets', null, 3], ['crafts', [0xffffff, 0xf0d8c8], 3], ['tray', PETALS, 3]],
  sweets: [['sweets', null, 6], ['jars', null, 2], ['packets', [0xf2e6d0, 0xffffff], 2], ['tray', [0xd8a457, 0xc98a3e], 2]],
  shells: [['shells', null, 6], ['crafts', [0xffffff, 0xe8e0d0], 2], ['tray', [0xeadfcf, 0xd7a78f], 2]],
  bangles: [['rods', null, 6], ['packets', [0xffffff, 0xf0c8d8], 2], ['toys', TOYS, 1]],
  toys: [['toys', TOYS, 6], ['packets', null, 2], ['rods', null, 1]],
  cloth: [['folded', CLOTH, 8]],
  crafts: [['crafts', [0xffffff, 0xe8d0b8, 0xd8e0e8], 5], ['shells', null, 1], ['folded', CLOTH, 2], ['pot_small', BRASS, 1]],
  brass: [['crafts', [0xe8c878, 0xd8b868], 4], ['pot_small', BRASS, 5]],
  snacks: [['jars', null, 4], ['tray', GRAIN, 5], ['packets', null, 3]],
  packets: [['packets', null, 5], ['jars', null, 4], ['tray', GRAIN, 2]],
  shoes: [['packets', [0x8a7060, 0x6a5a50, 0xa08870], 5], ['folded', [0x5a4a40, 0x7a5a48], 1]],
  coconuts: [['nuts', NUTS, 1]],
  bananas: [['hands', null, 5], ['tray', FRUIT, 1]],
  peanuts: [['heap', [0xbf9560, 0xb98d56, 0xc9a26a], 5], ['tray', [0xbf9560, 0xd8b878], 3]],
};
ON_TABLE.greens = ON_TABLE.vegetables;

/** Pieces in smaller or larger than they are drawn. */
const AS = { pot_small: ['pot', 0.62], sack_small: ['sack_open', 0.7], tub: ['bucket', 1.5], big_pot: ['pot', 1.25] };
const proto = (name) => `street_${AS[name]?.[0] ?? name}`;
const scaleOf = (name) => AS[name]?.[1] ?? 1;

/** Without repeating what lies beside it. */
function draw(rng, list, last) {
  const [name, colors] = rng.weighted(list.filter(([, , w]) => w > 0).map(([n, c, w]) => [[n, c], n === last ? w * 0.45 : w]));
  return [name, colors ? rng.pick(colors) : undefined];
}

/**
 * Goods laid out on something flat, in one row or two.
 * @param {string} goods a key of ON_TABLE @param {{x?: number, z?: number, halfX: number, halfZ: number, up: number}} on the free top
 * @param {number} [full] share of the places that are not empty
 * @returns {{items: Item[], top: number}} top: height of the highest
 */
export function layOut(goods, { x = 0, z = 0, halfX, halfZ, up }, rng, full = 0.94) {
  const list = ON_TABLE[goods] ?? ON_TABLE.packets;
  const items = [];
  let top = up;
  const rows = halfZ >= 0.42 ? 2 : 1;
  for (let k = 0; k < rows; k++) {
    let last = '';
    const n = Math.max(1, Math.round((2 * halfX) / 0.52));
    const pitch = (2 * halfX) / n;
    for (let i = 0; i < n; i++) {
      if (!rng.chance(full)) continue;
      const [name, tint] = draw(rng, list, last);
      last = name;
      const [w, d, h] = WARES[proto(name)];
      const size = scaleOf(name) * rng.range(0.88, 1.08) * Math.min(1, (pitch * 0.5) / (w * scaleOf(name)));
      const room = halfZ / rows - d * size;
      items.push([proto(name), x - halfX + (i + 0.5) * pitch + rng.range(-0.02, 0.02), z + (rows === 1 ? 0 : (k * 2 - 1) * halfZ * 0.5) + rng.range(-1, 1) * Math.max(0, Math.min(0.05, room)), rng.range(-0.22, 0.22) + (rng.chance(0.3) ? Math.PI : 0), tint, up, size]);
      top = Math.max(top, up + h * size);
      // Coconuts, crates of fruit and stacks of cloth are piled up.
      if (name === 'nuts' && rng.chance(0.55)) {
        items.push([proto(name), items.at(-1)[1] + rng.range(-0.05, 0.05), items.at(-1)[2], rng.range(0, 6), rng.pick(NUTS), up + h * size * 0.62, size * 0.9]);
        top = Math.max(top, up + h * size * 1.55);
      }
    }
  }
  return { items, top };
}

const ROUND = 3;
/**
 * Things that stand on the ground, each at least 0.4 m high so that nobody steps over it. x is the middle of its place.
 * @type {Record<string, (rng: import('../shared/rng.js').Rng) => {w: number, d: number, h: number, items: Item[]}>} w and d: half sizes
 */
/** One over another. turn: rad to either side, or ROUND for what is. */
const heapUp = (name, tints, [least, most], step, spread = 0.02, turn = 0.12) => (rng) => {
  const n = rng.int(least, most);
  const [w, d, h] = WARES[proto(name)];
  const k = scaleOf(name);
  const base = rng.pick(tints);
  const items = Array.from({ length: n }, (_, i) => [proto(name), rng.range(-spread, spread), rng.range(-spread, spread), rng.range(-turn, turn), i && rng.chance(0.5) ? rng.pick(tints) : base, i * step * k, k]);
  const skew = turn === ROUND ? 0 : turn * 0.7;
  return { w: w * k + spread + d * skew, d: d * k + spread + w * skew, h: ((n - 1) * step + h) * k, items };
};
const GROUND = {
  crates: heapUp('crate', CRATE, [2, 4], 0.272, 0.025, 0.14),
  boxes: heapUp('slat_box', FRUIT, [2, 3], 0.27),
  greens: heapUp('slat_box', VEGETABLES, [2, 3], 0.27),
  cartons: heapUp('carton', CARD, [2, 4], 0.27, 0.03, 0.18),
  sacks: (rng) => {
    const n = rng.int(2, 3);
    const items = Array.from({ length: n }, (_, i) => ['street_sack', rng.range(-0.03, 0.03), rng.range(-0.02, 0.02), rng.range(-0.1, 0.1) + (rng.chance(0.5) ? Math.PI : 0), rng.pick(JUTE), i * 0.195, 1]);
    return { w: 0.41, d: 0.27, h: 0.24 + (n - 1) * 0.195, items };
  },
  grain: (rng) => {
    const n = rng.int(1, 3);
    return { w: 0.235 * n, d: 0.24, h: 0.5, items: Array.from({ length: n }, (_, i) => ['street_sack_open', (2 * i - n + 1) * 0.232, rng.range(-0.02, 0.02), rng.range(0, 6), rng.pick(GRAIN), 0, rng.range(0.93, 1.04)]) };
  },
  drum: heapUp('drum', DRUM, [1, 1], 0, 0.01, 0.05),
  buckets: (rng) => {
    // One in another, handles down.
    const n = rng.int(3, 7);
    const tint = rng.pick(PAIL);
    return { w: 0.17, d: 0.17, h: 0.29 + (n - 1) * 0.075, items: Array.from({ length: n }, (_, i) => ['street_bucket', rng.range(-0.008, 0.008), rng.range(-0.008, 0.008), rng.range(0, 6), i % 3 === 2 ? rng.pick(PAIL) : tint, i * 0.075, 1]) };
  },
  /** Clothes or bags on a rail, drawn by itself: see drawRack() in tarps.js. */
  rail: (rng) => ({ w: 0.72, d: 0.23, h: 1.54, items: [], single: [['rack', 0, 0, 0, { half: 0.68, height: 1.5, kind: rng.pick(['garments', 'garments', 'bags']), drop: rng.range(0.7, 0.95), seed: rng.int(0, 0xffffff) }]] }),
  canisters: (rng) => {
    const n = rng.int(1, 3);
    return { w: 0.145 * n, d: 0.11, h: 0.37 * 1.1, items: Array.from({ length: n }, (_, i) => ['street_canister', (2 * i - n + 1) * 0.143, rng.range(-0.015, 0.015), rng.range(-0.15, 0.15), rng.pick(OIL), 0, rng.range(1.08, 1.14)]) };
  },
  pots: heapUp('pot', POT, [2, 4], 0.235, 0.012, ROUND),
  brass: heapUp('big_pot', BRASS, [2, 3], 0.235, 0.01, ROUND),
  tins: (rng) => {
    const [n, k] = [rng.int(1, 3), rng.int(1, 2)];
    const items = [];
    for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) if (j === 0 || rng.chance(0.7)) items.push(['street_tin', (2 * i - n + 1) * 0.122, rng.range(-0.01, 0.01), rng.range(-0.06, 0.06), rng.pick(TIN), j * 0.352, 1.02]);
    return { w: 0.125 * n, d: 0.14, h: Math.max(...items.map((q) => q[5])) + 0.375, items };
  },
  stools: (rng) => {
    const n = rng.int(1, 3);
    const tint = rng.pick(STOOL);
    return { w: 0.185 * n, d: 0.2, h: 0.44, items: Array.from({ length: n }, (_, i) => ['street_stool', (2 * i - n + 1) * 0.183, rng.range(-0.02, 0.02), rng.range(-0.08, 0.08), rng.chance(0.75) ? tint : rng.pick(STOOL)]) };
  },
  /** Stools one over another. */
  stooled: heapUp('stool', STOOL, [3, 7], 0.085, 0.006, 0.05),
  cooler: (rng) => ({ w: 0.51, d: 0.32, h: 0.88, items: [['street_cooler', 0, 0, 0, rng.pick(ICE)]] }),
  brooms: (rng) => ({ w: 0.21, d: 0.21, h: 1.06, items: [['street_brooms', 0, 0, rng.range(0, 6), rng.pick([0xffffff, 0xe8dcc0, 0xd8d0b8])]] }),
  ropes: heapUp('rope', ROPE, [3, 5], 0.145, 0.015, ROUND),
  nuts: (rng) => {
    // A heap that is never the same: some clusters on the ground, others on top of them.
    const n = rng.int(1, 3);
    const items = [];
    for (let i = 0; i < n; i++) for (const z of [-0.17, 0.17]) items.push(['street_nuts', (2 * i - n + 1) * 0.225 + rng.range(-0.03, 0.03), z + rng.range(-0.02, 0.02), rng.range(0, 6), rng.pick(NUTS), 0, rng.range(0.96, 1.08)]);
    for (let i = 0; i < n; i++) if (n === 1 || rng.chance(0.75)) items.push(['street_nuts', (2 * i - n + 1) * 0.2, rng.range(-0.06, 0.06), rng.range(0, 6), rng.pick(NUTS), 0.2, rng.range(0.9, 1)]);
    return { w: 0.24 * n + 0.02, d: 0.37, h: 0.5, items };
  },
};
export const GROUND_KINDS = Object.freeze(Object.keys(GROUND));

/** What a trade puts on the ground, on a table if it has one, and what it hangs out; `table`: how likely that is where there is room. */
const TRADE = {
  general: { goods: 'packets', table: 0.35, hang: 'packets', out: { crates: 4, cartons: 4, sacks: 3, grain: 5, tins: 2, cooler: 3, brooms: 2, canisters: 2, buckets: 1 } },
  drinks: { goods: 'packets', table: 0.35, hang: 'packets', out: { cooler: 6, crates: 7, nuts: 3, stools: 2, cartons: 2, drum: 1 } },
  sweets: { goods: 'sweets', table: 0.85, hang: 'garlands', out: { cartons: 4, tins: 4, stools: 2, sacks: 2, drum: 1, canisters: 2 } },
  tea: { goods: 'snacks', table: 0.5, hang: 'packets', out: { stools: 7, crates: 3, drum: 2, tins: 1, canisters: 2, stooled: 1 } },
  puja: { goods: 'puja', table: 0.85, hang: 'garlands', out: { nuts: 3, cartons: 2, pots: 3, tins: 1, sacks: 1, brass: 1 } },
  garlands: { goods: 'flowers', table: 0.9, hang: 'garlands', out: { buckets: 4, boxes: 1, sacks: 2, drum: 1 } },
  textiles: { goods: 'cloth', table: 0.8, hang: 'garments', out: { rail: 4, cartons: 4, stools: 2, sacks: 2 } },
  applique: { goods: 'cloth', table: 0.7, hang: 'lanterns', out: { cartons: 3, stools: 2 } },
  crafts: { goods: 'crafts', table: 0.85, hang: 'lanterns', out: { cartons: 3, pots: 4, stools: 1, brass: 1 } },
  shells: { goods: 'shells', table: 0.9, hang: 'strings', out: { cartons: 2, stools: 1, pots: 1 } },
  brass: { goods: 'brass', table: 0.75, hang: 'vessels', out: { brass: 7, buckets: 1, cartons: 1 } },
  bangles: { goods: 'bangles', table: 0.85, hang: 'ribbons', out: { cartons: 3, stools: 2 } },
  fruit: { goods: 'fruit', table: 0.7, hang: 'bananas', out: { boxes: 8, crates: 2, nuts: 3, cartons: 2, sacks: 1 } },
  vegetables: { goods: 'vegetables', table: 0.6, out: { greens: 7, sacks: 3, grain: 2, crates: 1 } },
  stationery: { goods: 'packets', table: 0.7, hang: 'bags', out: { rail: 2, cartons: 5, stools: 1, buckets: 1 } },
  hardware: { goods: 'packets', table: 0.2, hang: 'vessels', out: { buckets: 5, ropes: 5, brooms: 5, pots: 3, tins: 5, drum: 2, canisters: 2 } },
  garments: { goods: 'cloth', table: 0.8, hang: 'garments', out: { rail: 7, cartons: 3, stools: 2 } },
  tailor: { goods: 'cloth', table: 0.4, hang: 'garments', out: { stools: 3, cartons: 2, sacks: 1 } },
  footwear: { goods: 'shoes', table: 0.8, hang: 'sandals', out: { cartons: 4, stools: 3 } },
  meals: { goods: 'snacks', table: 0.3, out: { stools: 6, stooled: 2, drum: 2, tins: 2, crates: 2, canisters: 1 } },
  cycles: { goods: 'packets', table: 0.2, hang: 'tyres', out: { drum: 1, tins: 2, buckets: 2, stools: 2, crates: 1 } },
  medicine: { goods: 'packets', table: 0, out: { cartons: 3, stools: 3 } },
};
const PLAIN = { goods: 'packets', table: 0.3, out: { stools: 3, cartons: 2, crates: 1 } };
/** Does a trade put out goods at all? Offices and repairers of telephones have a stool at most. */
export const tradeOf = (trade) => TRADE[trade] ?? PLAIN;

const TABLE_TINTS = [0x3f7a4d, 0x9a3b2e, 0x2f5f8a, 0x8a2f55, 0xb08a3a, 0xe4d9c0, 0x6a4c86, 0xa9602c, 0x2f7f86, 0x7f6b4a, 0x54565a];

/** A table with goods on it: half its width is n * 0.62. @returns {{w: number, d: number, h: number, items: Item[]}} */
export function tableWith(goods, n, rng) {
  const [w, d, up] = [WARES.street_table[0], WARES.street_table[1], WARES.street_table[2]];
  const clothed = rng.chance(0.62);
  const tint = rng.pick(TABLE_TINTS);
  const items = Array.from({ length: n }, (_, i) => {
    const x = (2 * i - n + 1) * w;
    return clothed ? ['street_table_cloth', x, 0, 0, rng.chance(0.8) ? tint : rng.pick(TABLE_TINTS)] : ['street_table', x, 0, rng.chance(0.5) ? Math.PI : 0, rng.pick([0xffffff, 0xe0d8cc, 0xc8bcae])];
  });
  const on = layOut(goods, { halfX: n * w - 0.04, halfZ: d - 0.06, up: up + 0.004 }, rng);
  return { w: n * w + 0.012, d: d + 0.03, h: on.top, items: [...items, ...on.items] };
}

/** Things side by side with their fronts in line, `width` metres long at most. One solid holds all of them: nobody gets between. */
export function display(trade, width, rng, { table = true, most = 6, deep = 0.72 } = {}) {
  const { goods, table: share, out } = tradeOf(trade);
  const parts = [];
  let left = width;
  if (table && left > 1.27 && deep >= 0.68 && rng.chance(share)) {
    const one = tableWith(goods, left > 2.5 && rng.chance(0.6) ? 2 : 1, rng);
    parts.push(one);
    left -= 2 * one.w + 0.03;
  }
  const seen = {};
  for (let i = 0; i < 9 && left > 0.36 && parts.length < most; i++) {
    const kind = rng.weighted(Object.entries(out).map(([k, w]) => [k, w / (1 + 3 * (seen[k] ?? 0))]));
    const one = GROUND[kind](rng);
    seen[kind] = (seen[kind] ?? 0) + 1;
    if (2 * one.w > left || 2 * one.d > deep) continue;
    if (rng.chance(0.5)) parts.push(one);
    else parts.unshift(one);
    left -= 2 * one.w + 0.03;
  }
  if (!parts.length) return null;
  const scene = inLine(parts, rng);
  // Somebody sells at a table, if it is not only a small one between other things.
  const manned = parts.some((p) => p.items[0]?.[0].startsWith('street_table')) && scene.halfX >= 1;
  return { ...scene, tag: manned ? 'prop:stall' : 'prop:wares' };
}

/** Several things from left to right as one scene, its middle in the middle. */
export function inLine(parts, rng) {
  const length = parts.reduce((sum, p) => sum + 2 * p.w, 0) + (parts.length - 1) * 0.03;
  const depth = Math.max(...parts.map((p) => p.d));
  let x = -length / 2;
  const [items, single] = [[], []];
  for (const p of parts) {
    // Flush with the front of the others, or a little behind; never so far that the solid stands out before them.
    const less = depth - p.d;
    const z = Math.min(less, Math.max(0, 0.36 - less)) * rng.range(0, 1);
    for (const [name, a, b, ...rest] of p.items) items.push([name, x + p.w + a, z + b, ...rest]);
    for (const [name, a, b, ...rest] of p.single ?? []) single.push([name, x + p.w + a, z + b, ...rest]);
    x += 2 * p.w + 0.03;
  }
  return { halfX: length / 2, halfZ: depth, height: Math.max(...parts.map((p) => p.h)), items, single };
}

/** Load of a cart from which snacks are sold: a glass case, jars and a stove beside it. */
export function snackCart({ halfX, up }, rng) {
  const [w, , h] = WARES.street_case;
  const side = rng.chance(0.5) ? 1 : -1;
  const rest = layOut('snacks', { x: side * (w + 0.02), halfX: halfX - w - 0.02, halfZ: 0.5, up }, rng, 0.9);
  return { items: [['street_case', -side * (halfX - w), 0, 0, undefined, up, rng.range(0.96, 1)], ...rest.items], top: Math.max(up + h, rest.top) };
}

/** Trays, baskets and open sacks in a row, on crates or boxes so that one sees what is in them. */
export function trays(goods, rng) {
  const n = rng.int(3, 4);
  const list = ON_TABLE[goods];
  const colors = list.find(([name]) => name === 'tray')?.[1] ?? list[0][1] ?? NUTS;
  const items = [];
  let h = 0;
  for (let i = 0; i < n; i++) {
    const x = (2 * i - n + 1) * 0.246 + rng.range(-0.012, 0.012);
    const color = rng.pick(colors);
    if (rng.chance(0.35)) {
      const k = rng.range(0.82, 0.94);
      items.push(['street_sack_open', x, rng.range(-0.05, 0.05), rng.range(0, 6), color, 0, k]);
      h = Math.max(h, WARES.street_sack_open[2] * k);
      continue;
    }
    const [base, tints] = rng.pick([['crate', CRATE], ['carton', CARD]]);
    const [k, z] = [rng.range(0.72, 0.95), rng.range(-0.05, 0.05)];
    const [name, tint] = goods === 'coconuts' ? ['nuts', color] : goods === 'bananas' ? ['hands', undefined] : ['tray', color];
    items.push([proto(base), x, z, rng.range(-0.1, 0.1), rng.pick(tints), 0, k], [proto(name), x, z, rng.range(-0.4, 0.4), tint, WARES[proto(base)][2] * k, 0.92]);
    h = Math.max(h, WARES[proto(base)][2] * k + WARES[proto(name)][2] * 0.92);
  }
  return { w: n * 0.246 + 0.02, d: 0.28, h, items };
}

/**
 * Goods on a cloth on the ground: in front low ones on the cloth itself, behind them others in stacks or on boxes. The seller sits
 * behind them; often a bundle lies at a back corner of the cloth, on the given side.
 * @param {1 | -1} side
 */
export function onSheet(goods, side, rng) {
  const [w, d] = [rng.range(1.22, 1.42), 0.35];
  const items = [];
  let h = 0.37;
  const n = Math.round((2 * w) / 0.54);
  let last = '';
  // The front row has no gaps, else somebody would be held up by nothing there.
  for (let i = 0; i < n; i++) for (const row of [0, 1]) {
    if (i > 0 && i < n - 1 && !row && !rng.chance(0.85)) continue;
    const x = (i + 0.5) * ((2 * w) / n) - w + rng.range(-0.03, 0.03);
    const [name, tint] = draw(rng, ON_TABLE[goods], last);
    last = name;
    const k = scaleOf(name) * rng.range(0.86, 1);
    const high = WARES[proto(name)][2] * k;
    if (row) {
      items.push([proto(name), x, 0.17, rng.range(-0.35, 0.35), tint, 0.015, k]);
      continue;
    }
    const stacked = name === 'folded' || name === 'pot';
    const base = stacked ? high * 0.92 : WARES.street_carton[2] * 0.85;
    if (stacked) items.push([proto(name), x, -0.16, rng.range(-0.2, 0.2), tint, 0.015, k]);
    else items.push(['street_carton', x, -0.16, rng.range(-0.15, 0.15), rng.pick(CARD), 0.015, 0.85]);
    items.push([proto(name), x + rng.range(-0.02, 0.02), -0.16, rng.range(-0.3, 0.3), stacked && rng.chance(0.6) ? rng.pick(ON_TABLE[goods].find(([m]) => m === name)?.[1] ?? [0xffffff]) : tint, base + 0.015, k]);
    h = Math.max(h, base + high);
  }
  const solids = [];
  if (rng.chance(0.75)) {
    const [x, z, turn] = [side * (w - 0.35), -1.29, rng.range(-0.12, 0.12)];
    items.push(['street_sack', x, z, turn, rng.pick(JUTE), 0.01, 1], ['street_sack', x + 0.03, z, turn + Math.PI, rng.pick(JUTE), 0.2, 0.96]);
    solids.push({ tag: 'prop:sacks', x, z, halfX: 0.39, halfZ: 0.25, height: 0.43, turn });
  }
  const cloth = ['sheet', 0, -0.6, rng.range(-0.03, 0.03), { w: w + 0.1, d: 1, color: rng.pick([0x5f83a8, 0x7f9db8, 0xc9c4b4, 0xb7aa88, 0x8d9092, 0xa9784f]), seed: rng.int(0, 0xffffff) }];
  return { w: w - 0.03, d, h, items, single: [cloth], solids };
}

/** One of the things that stand on the ground, by its name. */
export const onGround = (kind, rng) => GROUND[kind](rng);
