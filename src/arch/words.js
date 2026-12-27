// What shops sell and what the boards of a street say. Houses know nothing of each other, so trade and wording are dealt out
// together along every street, like cards: one side has a round of forty places, 108 m, in which no card comes twice, the other
// side has cards with other words, and after that the round begins again. So two boards within a hundred metres of the same street
// never say the same, and shops of one trade never stand side by side. An eighth of the places have no words, because there are not
// more of them. Modelled, all of it; the words are generic ones from src/signage/boards.js.

import { Rng, hash32 } from '../shared/rng.js';
import { wordings } from '../signage/boards.js';
import { SHOP_WORDS } from '../signage/catalogue.js';
import { distinct } from './rhythm.js';
import { quarterOf } from './town.js';
import { TRADES, pickTrade } from './trades.js';

/** @typedef {{trade: string, say: string | null}} Card  `say`: the words in English, as the sign atlas knows them; null: no words */

/** Metres of street per card: about as wide as a shop with its pier. */
export const STALL = 2.7;
export const ROUND = 40;
/** Places in a round whose boards have no words. */
const MUTE = 5;
/** Shops this near to each other sell different things. */
const APART = 3;

/** Signs of firms on upper floors: metres of street for each of them, and places in a round of the same length. */
const PLOT = 12;
const PLOTS = 9;

const mod = (v, n) => ((v % n) + n) % n;

function shuffled(rng, list) {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** All that boards of a trade may say. What two trades could say is left to the first of them. */
const TEXTS = new Map();
function textsOf(trade) {
  if (TEXTS.size === 0) {
    const all = new Set();
    for (const key of Object.keys(TRADES)) {
      TEXTS.set(key, [...new Set([...(SHOP_WORDS[key] ?? []).map(({ en }) => en), ...wordings(key)])].filter((say) => !all.has(say)));
      for (const say of TEXTS.get(key)) all.add(say);
    }
  }
  return TEXTS.get(trade);
}

/** The words that boards on this side of a street may have. @returns {string[]} */
const sideOf = (trade, street, side) => textsOf(trade).filter((_, i) => ((i + hash32('side', street, trade)) & 1) === side);

/** Lay cards in a ring so that no trade comes back within APART places. */
function laidOut(rng, cards) {
  const left = cards.slice();
  const ring = [];
  const fits = (card, i) => {
    for (let d = 1; d <= APART; d++) for (const j of [i - d, i + d]) if (ring[mod(j, cards.length)]?.trade === card.trade) return false;
    return true;
  };
  for (let i = 0; i < cards.length; i++) {
    const good = left.filter((c) => fits(c, i));
    const card = rng.pick(good.length ? good : left);
    left.splice(left.indexOf(card), 1);
    ring[i] = card;
  }
  // What was left for the end may stand beside its like: it changes places with something farther away.
  for (let i = cards.length - 2 * APART; i < cards.length; i++) {
    if (fits(ring[i], i)) continue;
    for (let n = 0; n < cards.length; n++) {
      const j = (i + APART + 1 + n) % cards.length;
      [ring[i], ring[j]] = [ring[j], ring[i]];
      if (fits(ring[i], i) && fits(ring[j], j)) break;
      [ring[i], ring[j]] = [ring[j], ring[i]];
    }
  }
  return ring;
}

/** Streets that houses were built on lately. A town has hundreds, and a worker builds a quarter at a time. */
const decks = new Map();
function remembered(key, make) {
  let deck = decks.get(key);
  if (!deck) {
    if (decks.size > 300) decks.clear();
    decks.set(key, (deck = make()));
  }
  return deck;
}

/** The round of one side of a street: at every place a card and, at some, one that takes turns with it from round to round. */
const shopsOf = (street, side, zone) => remembered(`${zone} ${side} ${street}`, () => {
  const rng = new Rng('words', street, side, zone);
  const cards = [];
  for (const [trade, { where }] of Object.entries(TRADES)) {
    if (!where) continue;
    const say = sideOf(trade, street, side);
    for (const words of say) cards.push([{ trade, say: words }, (where[zone] ?? 1) / say.length]);
  }
  const taken = distinct(rng, cards, ROUND - MUTE);
  const spare = cards.map(([c]) => c).filter((c) => !taken.includes(c));
  while (taken.length < ROUND) taken.push({ trade: pickTrade(rng, zone), say: null });
  const ring = laidOut(rng, taken).map((card) => ({ card, other: null }));
  for (const card of spare) {
    const from = rng.int(0, ROUND - 1);
    for (let n = 0; n < ROUND; n++) {
      const at = (from + n) % ROUND;
      const near = Array.from({ length: 2 * APART + 1 }, (_, i) => ring[mod(at + i - APART, ROUND)]);
      if (ring[at].other || near.some((q) => q !== ring[at] && (q.card.trade === card.trade || q.other?.trade === card.trade))) continue;
      ring[at].other = card;
      break;
    }
  }
  return ring;
});

/**
 * @typedef {object} Deal  where a front stands in the dealing
 * @property {string} street @property {0 | 1} side @property {string} zone
 * @property {number} s  metres along the street, at the middle of the front @property {number} run  how much it grows with a metre along the wall
 * @property {boolean} behind  there is another house between this one and the street: that one has the words of this place
 */

/**
 * One street has one round, whatever quarters it runs through. Bada Danda has a carriageway for each direction, two streets in the
 * data; here it is one street with two sides.
 * @param {import('./town.js').Town} town @param {import('./plan.js').Wall | null} main @returns {Deal}
 */
export function dealOf(town, { street, side, s, run }, main, zone) {
  const behind = main !== null && Number.isFinite(main.dist) && main.clear < 9.5 && main.dist > main.clear + 1;
  if (zone === 'grand_road' && main && town.axis) {
    const [ax, az] = town.axis;
    const { ox, oz, ux, uz, nx, nz } = main.f;
    return { street: 'grand-road', side: nz * ax - nx * az > 0 ? 1 : 0, zone, behind, s: (ox + (ux * main.L) / 2) * ax + (oz + (uz * main.L) / 2) * az, run: ux * ax + uz * az };
  }
  const mid = town.middle?.(street);
  return { street, side, s, run, behind, zone: mid ? quarterOf(town, ...mid) : zone };
}

/** Metres along the street that x0..x1 of the front takes up, the lower number first. @returns {[number, number]} */
export function spanOf({ s, run }, L, x0, x1) {
  const [a, b] = [s + (x0 - L / 2) * run, s + (x1 - L / 2) * run];
  return a < b ? [a, b] : [b, a];
}

/** @returns {Card} for the place number `j` along one side of a street */
function cardAt({ street, side, zone }, j) {
  const { card, other } = shopsOf(street, side, zone)[mod(j, ROUND)];
  return other && hash32('turn', street, side, Math.floor(j / ROUND), mod(j, ROUND)) & 1 ? other : card;
}

/** Number of the place in which a span lies, and whether its middle belongs to it: so it does to one shop at most. */
function stallOf([a, b]) {
  const j = Math.floor((a + b) / 2 / STALL);
  const mid = (j + 0.5) * STALL;
  return { j, own: a <= mid && mid < b };
}

/**
 * Trades and words for the shops of a house.
 * @param {import('../shared/rng.js').Rng} rng @param {Deal} deal
 * @param {Array<[number, number]>} spans  metres along the street, shop by shop, from pier to pier @returns {Card[]}
 */
export function dealShops(rng, deal, spans) {
  const out = [];
  for (const span of spans) {
    const { j, own } = stallOf(span);
    if (own) {
      out.push(deal.behind ? { trade: cardAt(deal, j + ROUND / 2).trade, say: null } : cardAt(deal, j));
      continue;
    }
    // Two narrow shops in one place: the second sells something else than everybody around, and its board has no words.
    const around = Array.from({ length: 2 * APART + 1 }, (_, i) => cardAt(deal, j + i - APART).trade);
    out.push({ trade: pickTrade(rng, deal.zone, [...around, ...out.slice(-APART).map((c) => c.trade)]), say: null });
  }
  return out;
}

/** The card of a front without shops: for something else to say it. @returns {Card | null} */
export function cardOf(deal, L) {
  const { j, own } = stallOf(spanOf(deal, L, 0, L));
  return own && !deal.behind ? cardAt(deal, j) : null;
}

/** The round of the firms: what large signs, and advertisements on side walls, may say. */
const firmsOf = (street, side) => remembered(`firms ${side} ${street}`, () => {
  const rng = new Rng('firms', street, side);
  const cards = Object.keys(TRADES).filter((trade) => TRADES[trade].above).flatMap((trade) => sideOf(trade, street, side).map((say) => ({ trade, say })));
  const ring = shuffled(rng, cards).slice(0, PLOTS);
  while (ring.length < PLOTS) ring.push(null);
  return shuffled(rng, ring);
});

/**
 * The words that one large sign of a house may have: of every plot of twelve metres they belong to the house that stands across the
 * middle of it. @param {Deal} deal @param {number} L  width of the front, in metres
 * @returns {Card | null}
 */
export function firmOf(deal, L) {
  if (deal.behind) return null;
  const [a, b] = spanOf(deal, L, 0, L);
  const first = Math.ceil(a / PLOT - 0.5);
  const last = Math.floor(b / PLOT - 0.5);
  const ring = firmsOf(deal.street, deal.side);
  for (let j = first; j <= last; j++) {
    const card = ring[mod(j, PLOTS)];
    if (card) return card;
  }
  return null;
}
