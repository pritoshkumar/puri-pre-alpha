// Where boards hang: over shops and beside them, on parapets, and on steel frames on roofs. Decided once for all levels of detail;
// boards.js draws them. No two are alike: long and low ones touch short and high ones, some hang crooked or lean over the street, many
// have faded. Modelled, all of it: sizes and disorder after photographs of Puri that the project's critic compared (docs/references/
// architecture.md), the words are generic (words.js).

import { Rng, hash32 } from '../shared/rng.js';
import { UNDER } from './shops.js';
import { TRADES } from './trades.js';

/**
 * @typedef {object} Board
 * @property {'fascia' | 'plate' | 'counter' | 'blade' | 'banner' | 'parapet'} kind
 * @property {'words' | 'address' | 'worn'} shows  `worn`: colours only
 * @property {string} trade @property {string | null} say  words in English, for the sign atlas
 * @property {number} band  any whole number: arrangement of the words, colours
 * @property {number} x0 @property {number} x1 @property {number} y0 @property {number} y1
 * @property {number} z @property {number} d  where its back is, in front of the wall, and how thick it is
 * @property {number} old  0 as new, 1 bleached and dusty
 * @property {number} [roll] @property {number} [nod]  metres higher per metre to the right, metres farther out per metre upwards
 * @property {{h: number, band: number} | null} [foot]  a band with the address at its lower edge
 */

/** An address line lower than this (metres) could not be read, and one that takes more than this share of a board would be the board. */
const LINE = { least: 0.11, most: 0.24 };

/**
 * The band with the address at the foot of a board `h` metres high.
 * @returns {{h: number, band: number} | null} `band`: which of the colours in the sign atlas it would like to have
 */
function footOf(rng, h, often) {
  const [wanted, share, band] = [rng.chance(often), rng.range(0, 1), rng.int(0, 3)];
  const least = Math.max(0.2, LINE.least / h);
  return wanted && least <= LINE.most ? { h: h * (least + (LINE.most - least) * share), band } : null;
}

/** Everything on a wall that no board may cover, as [x0, x1, y0, y1]. */
function inTheWay(s) {
  const out = [];
  for (const o of s.openings) {
    if (o.type === 'shop') continue;
    const leaf = o.leaves ? (o.x1 - o.x0) / 2 + 0.05 : 0.1;
    out.push([o.x0 - leaf, o.x1 + leaf, o.y0 - 0.17, o.y1 + 0.14]);
  }
  for (const z of s.zones) out.push([z.x0, z.x1, z.y0 - 0.02, z.y1 + 0.05]);
  for (const b of s.balconies) out.push([b.x0, b.x1, b.y - 0.16, b.y + 1.05]);
  for (const q of s.shades) out.push([q.x0, q.x1, q.y - 0.06, q.y + 0.2]);
  for (const r of s.ribs) if (r.kind === 'fin' || r.kind === 'column') out.push([r.x0, r.x1, r.y0, r.y1]);
  for (const q of s.signs) out.push([q.x0, q.x1, q.y0, q.y1]);
  for (const u of s.units) out.push([u.x - 0.46, u.x + 0.46, u.y - 0.08, u.y + 0.62]);
  for (const q of s.lines) out.push([q.x0 - 0.05, q.x1 + 0.05, q.y - (q.long ?? 0.9), q.y + 0.04]);
  return out;
}

/** How far mouldings stand out behind a board from y0 to y1; boards hang in front of them. */
function relief(s, p, mass, y0, y1) {
  const old = p.style === 'matha' || p.style === 'lodge' || p.look.cornice;
  let d = 0;
  for (let k = Math.max(1, s.k0); k < s.k1; k++) if (mass.y[k] > y0 && mass.y[k] - 0.2 < y1) d = Math.max(d, old ? 0.095 : p.band ? 0.04 : 0);
  if (s.rail && s.y1 + 0.02 > y0 && s.y1 - 0.27 < y1) d = Math.max(d, old ? 0.215 : 0.055);
  return d;
}

/** Height of the lowest thing above y that stands over x0..x1. */
const lowestAbove = (things, x0, x1, y, most) => things.reduce((h, [a, b, low, high]) => (a < x1 && b > x0 && high > y + 0.02 && low < h ? low : h), most);

/** How a board hangs: one in four a little crooked, one in three with its top nearer to the street. */
const hung = (rng) => ({ roll: rng.chance(0.25) ? (rng.chance(0.5) ? 1 : -1) * rng.range(0.008, 0.032) : 0, nod: rng.chance(0.34) ? rng.range(0.05, 0.2) : 0, old: rng.float() ** 1.4 });

/**
 * All boards of a house, once its openings are known: those over and beside the shops, and its own signs.
 * @param {import('./layout.js').Strip[]} strips get `signs`, and the shops in them `boards`
 * @returns {import('./words.js').Card | null} the words that a sign of this house may have, if none has them yet
 */
export function hangSigns(strips, p, mass) {
  const hoarding = mass.boxes.find((b) => b.kind === 'hoarding');
  let card = hoarding?.say ? null : (p.firm ?? null);
  const front = strips.find((s) => s.main && s.k0 === 0);
  const signs = front && !['matha', 'shrine', 'shed'].includes(p.style) ? front : null;
  // The banner comes first: it needs a place of its own above the boards of the shops.
  if (signs && card && hangBanner(signs, p, mass, card)) card = null;
  for (const s of strips) if (s.k0 === 0 && s.openings.some((o) => o.type === 'shop')) hangBoards(s, p, mass);
  if (signs && !hoarding && hangRow(signs, p, card)) card = null;
  return card;
}

/** Boards over and beside the shops of one wall. */
function hangBoards(s, p, mass) {
  const rng = new Rng(p.seed, 'boards', s.i);
  const lines = rng.fork('address');
  const shops = s.openings.filter((o) => o.type === 'shop' && o.shop.trade).sort((a, b) => a.x0 - b.x0);
  const ground = mass.high[s.i];
  const things = inTheWay(s);
  const single = mass.y.length === 2 || mass.step?.from === 1;
  /** So far up a board may go: half a metre above the edge of a low roof, or to the windows of the first floor. */
  const most = single ? s.y1 + p.cap + (mass.step ? -0.05 : 0.45) : mass.y[1] + 1.35;
  shops.forEach((o, n) => {
    const { shop } = o;
    const { trade } = shop;
    const band = hash32('board', p.seed, s.i, n);
    const board = (kind, more) => ({ kind, trade, say: null, shows: 'worn', band, old: rng.float(), ...more });
    /** What the large one shows: its words, the address, or colours; the address at its foot only where it is not on it already. */
    const face = (h) => {
      const shows = shop.say ? 'words' : rng.chance(0.12) ? 'address' : 'worn';
      const foot = footOf(lines, h, 0.78);
      return { shows, say: shop.say ?? null, foot: shows === 'address' ? null : foot };
    };
    const boards = (shop.boards = []);
    const open = shop.kind !== 'shut';
    const words = Boolean(shop.say);
    // From the middle of one pier to the middle of the next: such boards touch. Others are shorter, or run on over the stairs beside them.
    const width = o.x1 - o.x0;
    const [left, right] = [n > 0 ? (shops[n - 1].x1 + o.x0) / 2 : Math.max(0.03, o.x0 - 0.14), n < shops.length - 1 ? (shops[n + 1].x0 + o.x1) / 2 : Math.min(s.L - 0.03, o.x1 + 0.14)];
    let [x0, x1] = [Math.max(left, o.x0 - 0.6), Math.min(right, o.x1 + 0.6)];
    const size = rng.float();
    if (size > 0.7 && width > 1.9) {
      const cut = (x1 - x0) * rng.range(0.1, 0.36);
      const share = rng.pick([0, 0.5, 1]);
      [x0, x1] = [x0 + cut * share, x1 - cut * (1 - share)];
    } else if (size < 0.16) {
      if (n === 0) x0 = Math.max(0.03, o.x0 - 1.25, x1 - 5);
      if (n === shops.length - 1) x1 = Math.min(s.L - 0.03, o.x1 + 1.25, x0 + 5);
    }
    const base = Math.max(o.y1 + 0.12, ground + UNDER + 0.03);
    const wanted = rng.weighted([[0.6, 3], [0.78, 4], [1, 3.4], [1.28, 2.4]]) * rng.range(0.88, 1.1);
    const free = lowestAbove(things, x0, x1, base, most) - 0.03;
    if (words || rng.chance(open ? 0.6 : 0.45)) {
      const hangs = hung(rng);
      const h = Math.min(wanted, free - base);
      // Below a balcony there is often no room: then the board hangs on its railing.
      const b = s.balconies.find((q) => q.k === 1 && q.x0 < x0 + 0.05 && q.x1 > x1 - 0.05);
      if (h < 0.5 && b && !s.lines.some((q) => q.rail && q.k === 1 && q.x0 < x1 && q.x1 > x0) && rng.chance(0.6)) {
        const high = Math.min(1.02, wanted);
        boards.push(board('fascia', { ...face(high), x0, x1, y0: b.y - 0.13, y1: b.y - 0.13 + high, z: b.depth + 0.02, d: 0.04, ...hangs, nod: 0 }));
      } else if (h > 0.27) {
        const y0 = base + rng.range(0, Math.max(0, Math.min(0.2, free - base - h)));
        const flat = h < 0.4 || Boolean(b);
        boards.push(board('fascia', { ...face(h), x0, x1, y0, y1: y0 + h, z: Math.max(relief(s, p, mass, y0, y0 + h), hangs.nod && !flat ? rng.range(0.02, 0.08) : rng.chance(0.3) ? rng.range(0.03, 0.12) : 0), d: rng.range(0.035, 0.11), ...hangs, ...(flat ? { nod: 0 } : {}) }));
      }
    }
    // Small ones do not say again what the large one says: prices nobody could read from here, or just colours.
    if (open && rng.chance(0.2)) {
      const w = rng.range(0.42, 0.62);
      const x = rng.chance(0.5) ? o.x0 + 0.08 : o.x1 - w - 0.08;
      boards.push(board('plate', { x0: x, x1: x + w, y0: o.y1 - 0.42 - rng.range(0, 0.12), y1: o.y1 - 0.12, z: -0.1, d: 0.02 }));
    }
    if (open && !shop.props?.some((q) => q.kind === 'cooler') && rng.chance(0.1)) boards.push(board('counter', { x0: 0, x1: 0, y0: o.y0 + 0.2, y1: o.y0 + 0.66, z: 0, d: 0 }));
  });
  // One sign per house stands out from the wall, above everybody's head and beside the boards.
  if (s.clear > 2.2 && shops.length && rng.chance(0.42)) {
    const o = rng.pick(shops);
    const x = rng.chance(0.5) ? o.x0 - 0.12 : o.x1 + 0.12;
    const y0 = Math.max(ground + 2.45, o.y1 + 0.2);
    const y1 = Math.min(y0 + rng.range(0.42, 0.75), lowestAbove(things, x - 0.05, x + 0.05, y0, most) - 0.05);
    // In front of the boards beside it.
    const z = Math.max(0.14, ...shops.flatMap((q) => q.shop.boards ?? []).filter((b) => b.kind === 'fascia' && b.x0 < x + 0.05 && b.x1 > x - 0.05).map((b) => b.z + b.d + (b.nod ?? 0) * (b.y1 - b.y0) + 0.04));
    if (x > 0.05 && x < s.L - 0.05 && y1 - y0 > 0.28 && z < 0.5) {
      o.shop.boards.push({ kind: 'blade', trade: o.shop.trade, say: null, shows: rng.chance(0.12) ? 'address' : 'worn', band: hash32('blade', p.seed, s.i), old: rng.float(), x0: x - 0.02, x1: x + 0.02, y0, y1, z, d: Math.min(0.75, s.clear * 0.22) });
    }
  }
}

/** A sign of the house. @param {import('./words.js').Card | null} card  its words */
function signOf(rng, p, nth, card, more) {
  const { roll, old } = hung(rng);
  return { trade: card?.trade ?? rng.pick(LOUD), say: card?.say ?? null, shows: card ? 'words' : rng.chance(0.14) ? 'address' : 'worn', band: hash32('sign', p.seed, nth), roll, nod: 0, old, foot: null, ...more };
}

/**
 * A printed banner with the words of a firm, on the railing of a balcony or on the wall above the shops.
 * @returns {boolean} is there one?
 */
function hangBanner(s, p, mass, card) {
  const rng = new Rng(p.seed, 'banner');
  const shops = s.openings.filter((o) => o.type === 'shop');
  if (p.levels < 2 || !shops.length || mass.step?.cover || !rng.chance(p.grand ? 0.5 : 0.8)) return false;
  const w = Math.min(s.L - 0.4, rng.range(2.1, 4.4));
  const h = rng.range(0.56, 0.98);
  const taken = inTheWay(s);
  const from = rng.int(0, shops.length - 1);
  const floor = mass.y[1];
  for (let i = 0; i < shops.length; i++) {
    const o = shops[(from + i) % shops.length];
    const x0 = Math.max(0.2, Math.min(s.L - w - 0.2, (o.x0 + o.x1 - w) / 2));
    const free = (y0, y1, own = null) => !taken.some(([a, b, low, high]) => a < x0 + w && b > x0 && low < y1 && high > y0 && !(own && a === own.x0 && b === own.x1));
    const b = s.balconies.find((q) => q.k === 1 && q.x0 < x0 + 0.02 && q.x1 > x0 + w - 0.02);
    const spot = b
      ? { y0: b.y - 0.06, z: b.depth + 0.03, ok: !s.lines.some((q) => q.rail && q.k === 1 && q.x0 < x0 + w && q.x1 > x0) && free(b.y - 0.06, b.y + h, b) }
      : [0.62, 0.3, 0.08, -0.1, -0.22].map((up) => ({ y0: floor + up, z: Math.max(0.03, relief(s, p, mass, floor + up, floor + up + h)), ok: free(floor + up, floor + up + h) })).find((q) => q.ok);
    if (!spot?.ok || spot.y0 < o.y1 + 0.52) continue;
    s.signs.push(signOf(rng, p, 0, card, { kind: 'banner', x0, x1: x0 + w, y0: spot.y0, y1: spot.y0 + h, z: spot.z, d: 0.025, roll: 0, foot: footOf(rng.fork('address'), h, 0.6) }));
    return true;
  }
  return false;
}

/**
 * Second row of boards, side by side on the parapet, some higher than it: on Grand Road only.
 * @returns {boolean} does one of them have the words of `card`?
 */
function hangRow(s, p, card) {
  const rng = new Rng(p.seed, 'row');
  if (!p.grand || p.roof !== 'terrace' || !s.rail || !rng.chance(ROW)) return false;
  const things = inTheWay(s);
  const [a, b] = [s.rail[0] + 0.08, s.rail[1] - 0.08];
  const z = p.look.parapet === 'slab' ? Math.min(0.35, Math.max(0.05, s.clear * 0.2)) + 0.02 : Math.max(0.1, p.style === 'lodge' || p.look.cornice ? 0.22 : 0);
  let x = a + (b - a) * rng.pick([0, 0, 0.12, 0.3]);
  let said = false;
  const worded = rng.int(0, Math.max(0, Math.round((b - x) / 3.2) - 1));
  for (let i = 0; i < 6 && b - x > 1.4; i++) {
    const w = Math.min(rng.range(1.6, 4.6), b - x);
    const h = rng.range(0.62, 1.24);
    // Nothing of the windows below may be covered.
    const over = things.reduce((y, [p0, p1, , high]) => (p0 < x + w && p1 > x && high < s.y1 + p.cap && high > y ? high : y), s.y1 - 0.35);
    const y0 = Math.max(over + 0.03, s.y1 + rng.range(-0.3, 0.12));
    if (y0 < s.y1 + p.cap * 0.6 && !s.lines.some((q) => q.rail && q.k === s.k1 && q.x0 < x + w && q.x1 > x)) {
      const mine = card && !said && i >= worded ? card : null;
      s.signs.push(signOf(rng, p, 1 + i, mine, { kind: 'parapet', x0: x, x1: x + w, y0, y1: y0 + h, z, d: 0.04 }));
      said ||= mine !== null;
    }
    x += w + (rng.chance(0.6) ? 0.015 : rng.range(0.1, 0.9));
  }
  return said;
}

/** Trades whose colours a sign without words may have. */
const LOUD = Object.keys(TRADES).filter((t) => !['medicine', 'fruit', 'vegetables'].includes(t));
/** Fronts of Grand Road with a second row of boards. */
const ROW = 0.36;

/** On Grand Road a hoarding is meant to stand every so many metres on either side, and moves this much to either side of its place. */
const EVERY = 48;
const STRAY = 10;
/** What they show takes turns. */
const SHEETS = ['empty', 'words', 'worn'];

/**
 * A steel frame on the roof with a hoarding of about 6 x 3 m, one third of them empty. Where one stands is decided along the street,
 * and the house that has the place carries it, if its roof can.
 * @param {(x0: number, x1: number, z0: number, z1: number) => boolean} fits is this inside the outline? @param {number} near where the roof begins, behind the wall
 */
export function hoardingOf(p, top, near, fits) {
  const w = p.main;
  if (!p.grand || !w || p.roof !== 'terrace' || w.L < 5.2 || p.levels < 1 || p.style === 'matha' || p.style === 'shrine' || p.style === 'shed') return null;
  const { street, side, s, run } = p.deal;
  const at = (k) => (k + 0.5 + side * 0.5) * EVERY + (hash32('hoarding', street, side, k) % 1000) / 1000 * 2 * STRAY - STRAY;
  for (let k = Math.floor((s - w.L / 2 - STRAY) / EVERY) - 1; at(k) < s + w.L / 2; k++) {
    if (at(k) < s - w.L / 2) continue;
    const rng = new Rng('hoarding', street, side, k);
    const wide = Math.min(rng.range(5.2, 7), w.L - 0.4);
    const x0 = Math.max(0.2, Math.min(w.L - 0.2 - wide, w.L / 2 + (at(k) - s) * Math.sign(run || 1) - wide / 2));
    const z1 = -near - rng.range(0.35, 0.6);
    const z0 = z1 - 1.35;
    if (!fits(x0, x0 + wide, z0, z1)) return null;
    const low = top + Math.max(p.cap + 0.12, rng.range(0.9, 1.5));
    const what = SHEETS[(((k + side) % 3) + 3) % 3];
    const words = what === 'words' && p.firm;
    return {
      kind: 'hoarding', x0, x1: x0 + wide, z0, z1, y0: top, low, y1: low + rng.range(2.4, 3.2), shows: what === 'words' ? (words ? 'words' : 'address') : what,
      trade: words ? p.firm.trade : rng.pick(LOUD), say: words ? p.firm.say : null, band: hash32('sheet', street, side, k), old: rng.range(0.2, 1), rust: rng.pick([0x6f6a62, 0x7d5f4a, 0x5f666b, 0x8a6a50]),
    };
  }
  return null;
}
