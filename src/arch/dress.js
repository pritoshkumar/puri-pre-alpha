// What bare stretches of wall carry: rain pipes, small vents, plaster that has come off at the foot, at corners and below the
// roof, cement where pipes and cables were let in, windows that were walled up, stains, bills, the concrete frame of brick
// walls, the torn edge of a new coat that turns the corner, now and then an old painted advertisement. Every mark has a cause
// and starts there; nothing floats in the middle of a wall. No wall keeps an empty rectangle of more than BLANK square metres.
// Everything here is modelled; what is painted on walls names a trade in English, or the town or its temple in Odia and English
// as the public signs do (src/signage/catalogue.js), or can no longer be read.

import { Rng } from '../shared/rng.js';
import { columnsOf } from './odd.js';

/** Largest area of a wall (square metres) that may stay without anything on it. */
export const BLANK = 25;
/** What this module aims for: less on walls that people walk past. */
const AIM = { seen: 16, blind: 23 };
/** Trades that paint their names on side walls. */

/**
 * @typedef {object} Mark  something flat on a wall
 * @property {'pipe' | 'ragged' | 'ring' | 'coat' | 'blocked' | 'chase' | 'runs' | 'rise' | 'advert' | 'bills' | 'column' | 'beam'} kind
 *   ragged: plaster off, or new cement, from one straight edge up to a torn one; coat: paint of the front that ends on this
 *   side; ring: new plaster around a window, which leaves its `hole` free; blocked: a window that was walled up; chase: a cable or pipe let into the wall; runs: black drips from the top;
 *   rise: damp from below
 * @property {number} x0 @property {number} x1 @property {number} y0 @property {number} y1
 * @property {number} seed
 * @property {'foot' | 'top' | 'left' | 'right' | 'pipe'} [side]  where a ragged mark has its straight edge; `pipe`: torn on both sides
 * @property {'brick' | 'cement' | 'old' | 'new' | 'grey'} [m]  old: an earlier coat, with cement showing in the middle of it; new: pale plaster
 *   without paint; grey: cement that is still dark
 * @property {number} age  wear of the wall
 * @property {string | null} [trade]  null: an advertisement too old to be read
 * @property {'puri' | 'jagannath_temple' | null} [word]  key of src/signage/catalogue.js that is painted there instead of a trade
 * @property {-1 | 0 | 1} [arrow]  points left or right along the wall to the temple
 * @property {Array<{x: number, y: number}>} [branches] of a pipe
 */

/** Rectangles [x0, x1, y0, y1] of a strip that already have something on them. */
export function takenOn(s) {
  const out = [];
  for (const o of s.openings) {
    const leaf = o.leaves ? (o.x1 - o.x0) / 2 + 0.05 : 0.06;
    out.push([o.x0 - (o.half > 0 ? 0.06 : leaf), o.x1 + (o.half < 0 ? 0.06 : leaf), o.y0 - 0.08, o.y1 + 0.08]);
    for (const b of o.shop?.boards ?? []) if (b.kind !== 'counter' && b.kind !== 'plate') out.push([b.x0, b.x1, b.y0, b.y1]);
  }
  for (const b of s.signs) out.push([b.x0, b.x1, b.y0, b.y1]);
  for (const z of s.zones) out.push([z.x0, z.x1, z.y0, z.y1]);
  for (const b of s.balconies) out.push([b.x0, b.x1, b.y - 0.25, b.y + 1]);
  for (const q of s.shades) out.push([q.x0, q.x1, q.y - 0.05, q.y + 0.15]);
  for (const r of s.ribs) if (r.kind !== 'band') out.push([r.x0, r.x1, r.y0, r.y1]);
  for (const m of s.marks) out.push([m.x0, m.x1, m.y0, m.y1]);
  for (const u of s.units) out.push([u.x - 0.42, u.x + 0.42, u.y - 0.05, u.y + 0.57]);
  for (const q of s.lines) out.push([q.x0 - 0.08, q.x1 + 0.08, q.y - (q.long ?? 0.9), q.y + 0.03]);
  if (s.flight) out.push([s.flight.x0, s.flight.x1, s.y0, s.flight.top + 1]);
  return out;
}

export const isFree = (taken, x0, x1, y0, y1) => !taken.some((t) => t[0] < x1 && t[1] > x0 && t[2] < y1 && t[3] > y0);

const level = (list) => {
  list.sort((a, b) => a - b);
  let n = 0;
  // Windows of a storey share their heights: a centimetre more or less makes no difference.
  for (const v of list) if (n === 0 || v - list[n - 1] > 0.01) list[n++] = v;
  list.length = n;
  return list;
};

/**
 * The largest empty rectangle between x0..x1 and y0..y1.
 * @param {number} [least] nothing smaller is of interest; then `area` stays 0
 */
export function largestBlank(x0, x1, y0, y1, taken, least = 0) {
  let best = { x0, x1: x0, y0, y1: y0, area: 0 };
  if ((x1 - x0) * (y1 - y0) <= least) return best;
  const inside = taken.filter((t) => t[0] < x1 && t[1] > x0 && t[2] < y1 && t[3] > y0).sort((a, b) => a[0] - b[0]);
  const lows = [y0];
  const highs = [y1];
  for (const t of inside) {
    if (t[3] < y1) lows.push(t[3]);
    if (t[2] > y0) highs.push(t[2]);
  }
  level(lows);
  level(highs);
  best.area = least;
  for (const lo of lows) {
    for (const hi of highs) {
      const h = hi - lo;
      if (h <= 0 || h * (x1 - x0) <= best.area) continue;
      let x = x0;
      for (const t of inside) {
        if (t[2] >= hi - 1e-6 || t[3] <= lo + 1e-6) continue;
        if ((t[0] - x) * h > best.area) best = { x0: x, x1: t[0], y0: lo, y1: hi, area: (t[0] - x) * h };
        if (t[1] > x) x = t[1];
      }
      if ((x1 - x) * h > best.area) best = { x0: x, x1, y0: lo, y1: hi, area: (x1 - x) * h };
    }
  }
  if (best.area === least) best.area = 0;
  return best;
}

/** @param {import('./layout.js').Strip[]} strips @param {import('./words.js').Card | null} card  words for an advertisement */
export function dressOf(strips, plan, p, mass, card = null) {
  const rng = new Rng(p.seed, 'dress');
  const odd = new Rng(p.seed, 'odd mark');
  /** Wear of the wall at hand. */
  let age = p.condition;
  let adverts = rng.chance(p.grand ? 0.25 : 0.5) ? 1 : 0;
  const shed = p.style === 'shed';
  for (const s of strips) {
    if (s.L < 0.9 || s.y1 - s.y0 < 1) continue;
    age = p.wear(s);
    const grounded = s.k0 === 0;
    const seen = s.seen || s.partly;
    const foot = grounded ? Math.max(mass.y[0], s.i >= 0 ? mass.high[s.i] : -Infinity) : s.y0;
    const top = s.y1;
    const H = top - foot;
    if (H < 1) continue;
    const skins = Array.from({ length: s.k1 - s.k0 }, (_, q) => p.skinOf(s, s.k0 + q));
    /** Storey at height y, and what it is finished with. */
    const storey = (y) => {
      let k = s.k0;
      while (k + 1 < s.k1 && y > mass.y[k + 1]) k++;
      return k;
    };
    const kindAt = (y) => skins[storey(y) - s.k0].kind;
    /** Where the wall stands on the outline itself, whatever sticks out begins above people's heads. */
    const clear = grounded && s.inset < 0.05 ? foot + 2.2 : foot;
    const taken = takenOn(s);
    const put = (m) => {
      s.marks.push({ seed: rng.int(0, 0xffffff), age, ...m });
      taken.push([m.x0, m.x1, m.y0, m.y1]);
    };
    if (seen && p.turn === 'edge' && !p.inCoat(s)) for (const side of ['left', 'right']) turnOf(context(), side);
    function context() {
      return { s, put, taken, foot, top, clear, kindAt, storey, seen };
    }
    skins.forEach((skin, q) => {
      if (skin.kind === 'brick') frame(context(), Math.max(foot, mass.y[s.k0 + q]), Math.min(top, mass.y[s.k0 + q + 1]), s.k0 + q);
    });
    if (s.main && (p.odd === 'patch' || s.mended)) mend(context());
    if (s.main && p.odd === 'advert') fade(context());
    if (s.wet !== undefined) pipe(context(), [s.wet, s.wet + 0.12, s.wet - 0.12]);
    if (seen && !shed && s.L > 2.2) {
      // Fronts have one pipe at most, at one end; nobody paints around two.
      const count = s.main ? Number(rng.chance(p.grand ? 0.35 : 0.6)) : rng.weighted([[0, s.wet === undefined ? 2 : 5], [1, 5], [2, s.L > 6 ? 3 : 0]]);
      for (let i = 0; i < count; i++) pipe(context(), s.main ? [0.12, s.L - 0.12] : undefined);
    }
    if (!shed && s.L > 2) decay(context());
    // The largest walls of town get by with fewer and larger marks.
    const aim = (s.L * H > 160 ? 1.25 : 1) * (seen ? AIM.seen : AIM.blind);
    for (let guard = 0; guard < (seen ? 90 : 40); guard++) {
      const q = largestBlank(0, s.L, foot, top, taken, Math.min(aim, BLANK - 2));
      if (q.area === 0) break;
      put(choose(context(), q));
    }
    // Bills go where people pass by.
    if (seen && grounded && !shed && s.clear > 1.4 && !(s.main && p.grand) && rng.chance(s.main ? 0.12 : 0.3)) {
      const w = rng.range(0.7, 2.2);
      for (const x of [0.35, s.L - w - 0.35, rng.range(0.3, Math.max(0.31, s.L - w - 0.3))]) {
        const y = foot + rng.range(0.75, 1);
        if (x < 0.15 || x + w > s.L - 0.15 || !isFree(taken, x - 0.05, x + w + 0.05, y, y + 1.15)) continue;
        put({ kind: 'bills', x0: x, x1: x + w, y0: y, y1: y + 1.1 });
        break;
      }
    }
  }

  /** The new coat of the front goes round the corner and ends where the painter's arm did. */
  function turnOf({ s, put, foot, top }, side) {
    const beside = side === 'left' ? s.left : s.right;
    if (!beside || !p.inCoat(beside)) return;
    let w = Math.min(rng.range(0.35, 1.5), s.L * 0.6);
    for (const [x0, x1, y0, y1] of takenOn(s)) if (y1 > foot && y0 < top) w = Math.min(w, side === 'left' ? x0 - 0.04 : s.L - x1 - 0.04);
    if (w < 0.14) return;
    // It takes the end of the parapet with it.
    const up = s.rail && p.parapet > 0.4 && (side === 'left' ? s.rail[0] < 0.02 : s.rail[1] > s.L - 0.02) ? top + p.cap - 0.08 : top;
    put({ kind: 'coat', side, x0: side === 'left' ? 0 : s.L - w, x1: side === 'left' ? w : s.L, y0: foot, y1: up });
  }

  /** The largest empty field of a front, above its shops if it has any. */
  function field({ s, taken, foot, top }, least) {
    const shops = s.k0 === 0 && mass.front.kind === 'shops';
    const q = largestBlank(0.12, s.L - 0.12, shops ? mass.y[1] + 0.05 : foot + 0.6, top - 0.04, taken, least);
    return q.area > 0 ? { ...q, w: q.x1 - q.x0, h: q.y1 - q.y0 } : null;
  }

  /**
   * New plaster: around windows that were put in later, and over a crack where the wall has room for one. Cement on a light
   * wall, pale and unpainted plaster on a dark one.
   */
  function mend(at) {
    const { s, put } = at;
    const tone = (y) => {
      const { flat } = p.skinOf(s, at.storey(y));
      return ((flat >> 16) & 255) * 0.3 + ((flat >> 8) & 255) * 0.59 + (flat & 255) * 0.11 > 165 ? 'grey' : 'new';
    };
    const windows = s.openings.filter((o) => o.type === 'window' && !o.fill && !o.box);
    for (let n = windows.length > 4 ? 2 : 1; n > 0 && windows.length; n--) {
      const o = windows.splice(odd.int(0, windows.length - 1), 1)[0];
      const near = s.openings.concat(s.zones).filter((q) => q !== o && q.y0 < o.y1 && q.y1 > o.y0);
      const room = (side) => Math.max(0.06, Math.min(odd.range(0.35, 0.75), side < 0 ? o.x0 : s.L - o.x1, ...near.map((q) => (side < 0 ? o.x0 - q.x1 : q.x0 - o.x1)).filter((v) => v > -0.01).map((v) => v - 0.05)));
      const [y0, y1] = [Math.max(mass.y[o.k] + 0.05, o.y0 - odd.range(0.35, 0.8)), Math.min(mass.y[o.k + 1] - 0.05, o.y1 + odd.range(0.2, 0.45))];
      put({ kind: 'ring', m: tone(o.y0), x0: o.x0 - room(-1), x1: o.x1 + room(1), y0, y1, hole: [o.x0, o.x1, o.y0, o.y1] });
    }
    const q = field(at, 2);
    if (!q) return;
    const upright = q.h > q.w;
    const [w, h] = upright ? [Math.min(q.w, odd.range(1.1, 2)), Math.min(q.h, odd.range(2, 3.4))] : [Math.min(q.w, odd.range(2.4, 5)), Math.min(q.h, odd.range(1, 1.8))];
    const x0 = q.x0 + (q.w - w) * odd.float();
    // Upright ones follow a crack; the others hang from the floor above or stand on the one below.
    const low = upright ? odd.float() : odd.int(0, 1);
    const y0 = q.y0 + (q.h - h) * low;
    put({ kind: 'ragged', side: upright ? 'pipe' : low ? 'top' : 'foot', m: tone(y0 + h / 2), x0, x1: x0 + w, y0, y1: y0 + h });
  }

  /** What is left of an advertisement that was painted on the parapet, or on the widest piece of wall. */
  function fade(at) {
    const { s, put, top } = at;
    const mark = { kind: 'advert', trade: null, word: null, arrow: 0 };
    const wide = s.rail && p.look.parapet === 'plain' && p.parapet > 0.7 ? s.rail[1] - s.rail[0] - 0.5 : 0;
    const q = field(at, 5);
    if (q && q.w > 2.4 && q.h > 1.3 && (wide < 2.4 || q.area > 9)) {
      const w = Math.min(q.w, odd.range(2.6, 4.6), q.h * 2.2);
      const h = Math.min(q.h - 0.1, w * odd.range(0.5, 0.75));
      const x0 = q.x0 + (q.w - w) * odd.float();
      const y0 = q.y0 + 0.05 + (q.h - 0.1 - h) * odd.float();
      put({ ...mark, x0, x1: x0 + w, y0, y1: y0 + h });
    } else if (wide > 2.4) {
      const w = Math.min(wide, odd.range(4, 8));
      const x0 = s.rail[0] + 0.25 + (wide - w) * odd.float();
      put({ ...mark, x0, x1: x0 + w, y0: top + 0.06, y1: top + p.cap - 0.13 });
    }
  }

  /** Columns and beam of a storey that was never plastered. */
  function frame({ s, put, taken }, y0, y1, k) {
    if (y1 - y0 < 0.6) return;
    for (const at of columnsOf(s.L, p.seed)) {
      const x = [0, 0.35, -0.35, 0.7, -0.7].map((d) => at + d).find((v) => v > 0.12 && v < s.L - 0.12 && isFree(taken, v - 0.13, v + 0.13, y0, y1));
      if (x !== undefined) put({ kind: 'column', x0: x - 0.12, x1: x + 0.12, y0, y1 });
    }
    put({ kind: 'beam', x0: 0, x1: s.L, y0: mass.y[k + 1] - 0.3, y1: mass.y[k + 1] });
  }

  /** Rain or waste pipe, with branches from the vents nearby; often in a strip of newer cement. */
  function pipe({ s, taken, put, clear: foot, top, kindAt }, only) {
    if (top - foot < 1.5) return false;
    for (const x of only ?? [rng.range(0.1, 0.22), s.L - rng.range(0.1, 0.22), rng.range(0.4, s.L - 0.4), rng.range(0.4, s.L - 0.4)]) {
      if (x < 0.07 || x > s.L - 0.07 || !isFree(taken, x - 0.07, x + 0.07, foot, top)) continue;
      const branches = [];
      for (const o of s.openings) {
        if (o.type !== 'vent' || o.y0 < foot + 0.5) continue;
        const to = (o.x0 + o.x1) / 2;
        const y = o.y0 - 0.16;
        if (Math.abs(to - x) < 2.6 && isFree(taken, Math.min(x, to) + 0.08, Math.max(x, to) - 0.08, y - 0.05, y + 0.05)) branches.push({ x: to, y });
      }
      put({ kind: 'pipe', x0: x - 0.06, x1: x + 0.06, y0: foot, y1: top, branches });
      const half = rng.range(0.16, 0.3);
      if (kindAt(foot + 1) === 'paint' && x > half + 0.1 && x < s.L - half - 0.1 && rng.chance(0.2 + age * 0.45)) {
        // From one floor to the next, or all the way up.
        const y1 = rng.chance(0.5) ? top : Math.min(top, foot + rng.range(1.6, 3.4));
        s.marks.push({ kind: 'ragged', side: 'pipe', m: 'cement', x0: x - half, x1: x + half, y0: foot, y1, age, seed: rng.int(0, 0xffffff) });
      }
      return true;
    }
    return false;
  }

  /** Where plaster comes off first: at the foot, at free corners, below the roof. At most two places on a wall. */
  function decay({ s, put, taken, foot, top, kindAt, seen }) {
    const fresh = p.inCoat(s);
    const lot = fresh ? 0.3 : (s.main ? 0.55 : 1) * (0.12 + age);
    let left = 2;
    const free = (x0, x1, y0, y1) => isFree(taken, x0 + 0.02, x1 - 0.02, y0, y1);
    const skin = (y) => (fresh ? rng.pick(['old', 'old', 'cement']) : kindAt(y) === 'paint' || kindAt(y) === 'cement' ? rng.weighted([['brick', kindAt(y) === 'paint' ? 5 : 7], ['cement', kindAt(y) === 'paint' ? 4 : 0]]) : null);
    if (s.k0 === 0 && rng.chance(0.62 * lot) && !(s.main && p.clad !== null)) {
      const m = skin(foot + 0.3);
      const w = Math.min(s.L - 0.05, Math.max(1.2, s.L * rng.range(0.22, 0.6)), 6);
      const h = Math.min((top - foot) * 0.4, rng.range(0.35, 0.8) + age * 0.6);
      for (const x of rng.chance(0.5) ? [0, s.L - w, rng.range(0, s.L - w)] : [s.L - w, 0, rng.range(0, s.L - w)]) {
        if (!m || !free(x, x + w, foot, foot + h)) continue;
        put({ kind: 'ragged', side: 'foot', m, x0: x, x1: x + w, y0: foot, y1: foot + h });
        left--;
        break;
      }
    }
    if (s.rail && rng.chance(0.5 * lot) && p.parapet > 0.2) {
      const m = skin(top - 0.3);
      const w = Math.min(s.L - 0.05, rng.range(1.2, 3.6));
      const h = rng.range(0.35, 0.7) + age * 0.35;
      for (const x of [rng.range(0, s.L - w), 0, s.L - w]) {
        if (!m || !free(x, x + w, top - h, top)) continue;
        put({ kind: 'ragged', side: 'top', m, x0: x, x1: x + w, y0: top - h, y1: top });
        left--;
        break;
      }
    }
    if (left > 0 && seen && rng.chance(0.55 * lot)) {
      const right = rng.chance(0.5);
      if (right ? s.right.seen : s.left.seen) {
        const w = Math.min(s.L * 0.3, rng.range(0.28, 0.6));
        const h = Math.min(top - foot, rng.range(1.1, 2.7));
        const y0 = rng.chance(0.6) ? foot : foot + (top - foot - h) * rng.float();
        const m = skin(y0 + h / 2);
        const [x0, x1] = right ? [s.L - w, s.L] : [0, w];
        if (m && free(x0, x1, y0, y0 + h)) put({ kind: 'ragged', side: right ? 'right' : 'left', m, x0, x1, y0, y1: y0 + h });
      }
    }
  }

  /** Something for an empty rectangle of a wall. */
  function choose(context, q) {
    const { s, taken, foot, top, clear, kindAt, storey, seen } = context;
    const [w, h] = [q.x1 - q.x0, q.y1 - q.y0];
    const kind = kindAt((q.y0 + q.y1) / 2);
    const high = q.y1 > top - 0.06;
    /** Heights of the lowest storey, within an empty field, that has room for an advertisement. */
    const field = (r) => {
      for (let k = s.k0; k < s.k1; k++) {
        const [lo, hi] = [Math.max(r.y0 + 0.15, mass.y[k] + 0.12), Math.min(r.y1 - 0.15, mass.y[k + 1] - 0.28)];
        if (hi - lo > 1.35) return [lo, hi];
      }
      return null;
    };
    if (adverts > 0 && !shed && !s.main && (seen ? s.clear > 3 || s.partly : top - foot > 5) && w > 3 && h > 2 && kind !== 'body' && field(q) !== null) {
      adverts--;
      // Between two floors, so that no moulding runs through it.
      const [lo, hi] = field(q);
      const wide = Math.min(w - 0.4, rng.range(2.9, 5.4));
      const tall = Math.min(hi - lo, wide * rng.range(0.42, 0.62), 2.7);
      const x0 = q.x0 + (w - wide) * rng.range(0.2, 0.8);
      const y0 = Math.max(lo, Math.min(hi - tall, foot + rng.range(0.9, 2.6)));
      const mark = { kind: 'advert', x0, x1: x0 + wide, y0, y1: y0 + tall, trade: card?.say ? card.trade : null, say: card?.say ?? null, word: null, arrow: 0 };
      const words = rng.fork('words');
      if (seen && p.temple && words.chance(0.34)) {
        // The way to the temple, where the wall runs that way; otherwise the name of the town.
        const [ax, az] = [p.temple[0] - p.x, p.temple[1] - p.z];
        const far = Math.hypot(ax, az);
        const along = (ax * s.f.ux + az * s.f.uz) / (far || 1);
        const to = far > 120 && far < 1100 && Math.abs(along) > 0.75;
        const word = to ? 'jagannath_temple' : words.chance(0.35) ? 'puri' : null;
        if (word) Object.assign(mark, { trade: null, say: null, word, arrow: to ? Math.sign(along) : 0 });
      }
      return mark;
    }
    const kinds = shed || kind === 'body'
      ? [['chase', 1]]
      : [['runs', high ? 1.4 + age * 2 : 0], ['chase', 1], ['blocked', w > 1.7 && h > 2 && kind !== 'brick' ? 1.1 : 0], ['pipe', seen && !s.main && high && q.y0 <= clear && w > 1.2 ? 2 : 0], ['vent', seen && !shed ? (s.main ? 0.7 : 2.6) : 0]];
    const pick = rng.weighted(kinds.filter(([, v]) => v > 0));
    if (pick === 'vent' || pick === 'blocked') {
      // In the storey nearest to the middle of the empty field, if one has its place there.
      const cx = q.x0 + w * rng.range(0.38, 0.62);
      const [half, y, tall] = pick === 'vent' ? [0.24, 1.65, 0.5] : [rng.range(0.4, 0.62), 0.85, 1.25];
      for (let k = s.k1 - 1; k >= s.k0; k--) {
        const y0 = mass.y[k] + y;
        const y1 = Math.min(y0 + tall, mass.y[k + 1] - 0.35);
        if (y1 - y0 < tall * 0.6 || y0 < q.y0 + 0.2 || y1 > q.y1 - 0.2 || !isFree(taken, cx - half - 0.1, cx + half + 0.1, y0 - 0.2, y1 + 0.2)) continue;
        if (pick === 'blocked') return { kind: 'blocked', x0: cx - half, x1: cx + half, y0, y1, m: rng.chance(0.6) ? 'brick' : 'cement' };
        s.openings.push({ type: 'vent', x0: cx - half, x1: cx + half, y0, y1, k });
        return { kind: 'runs', x0: cx - 0.26, x1: cx + 0.26, y0: Math.max(q.y0, y0 - rng.range(0.7, 1.3)), y1: y0, below: true };
      }
    }
    if (pick === 'pipe') {
      const x = q.x0 + w * rng.range(0.35, 0.65);
      return { kind: 'pipe', x0: x - 0.06, x1: x + 0.06, y0: clear, y1: top, branches: [] };
    }
    if (pick === 'runs') {
      const wide = Math.min(w, Math.max(1.4, w * rng.range(0.3, 0.6)), 5);
      const x0 = q.x0 + (w - wide) * rng.range(0.25, 0.75);
      return { kind: 'runs', x0, x1: x0 + wide, y0: q.y1 - Math.min(h, Math.max(1, h * rng.range(0.3, 0.6)), 3.4), y1: q.y1 };
    }
    // A chase cuts the field across its longer side: upright behind a cable, or level from window to window.
    if (w > h * 1.1) {
      const x = q.x0 + w * rng.range(0.36, 0.64);
      const half = rng.range(0.045, 0.09);
      return { kind: 'chase', x0: x - half, x1: x + half, y0: q.y0, y1: q.y1 };
    }
    const k = storey((q.y0 + q.y1) / 2);
    const at = mass.y[k] + 2.35 > q.y0 + 0.4 && mass.y[k] + 2.35 < q.y1 - 0.4 ? mass.y[k] + 2.35 : q.y0 + h * rng.range(0.4, 0.6);
    return { kind: 'chase', x0: q.x0, x1: q.x1, y0: at, y1: at + rng.range(0.08, 0.15) };
  }
}
