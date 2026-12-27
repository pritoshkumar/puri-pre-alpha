// Boards over shops: what they say, how the words are arranged, and in which colours. MODELLED, in the manner of boards seen on
// photographs of Puri (docs/references/signage.md): Odia large with English small, loud colours beside bleached ones, no two alike.
// They name kinds of goods and services, never a business. Odia is painted only where a published page has the very words
// (SHOP_WORDS in catalogue.js).
//
// A face holds no colours, only how much of a pixel belongs to the letters and how much to a second colour. The colours are SWATCHES
// on the same sheet, and u says which (swatches.js), so that one face serves boards of every colour.

import { TRADES } from '../arch/trades.js';
import { SHOP_WORDS } from './catalogue.js';
import { setLine } from './raster.js';
import { SWATCHES } from './swatches.js';

/** Trades whose boards keep to certain colours; all others have any. */
const KEEPS = Object.freeze({ medicine: [2, 3, 4, 8, 11, 17], meals: [0, 4, 5, 11, 12, 13, 16], fruit: [0, 4, 5, 11, 12, 14, 15], vegetables: [0, 1, 4, 11, 12, 13] });

/** Other words for the same trade, besides the one in TRADES. */
const ALSO = Object.freeze({
  general: ['Grocery store', 'Provision store'], sweets: ['Sweets and snacks', 'Fresh sweets'], khaja: ['Fresh khaja', 'Puri khaja'],
  tea: ['Tea stall', 'Tea and tiffin'], puja: ['Puja store', 'Items for puja'], garlands: ['Flower shop', 'Fresh garlands'],
  textiles: ['Handloom sarees', 'Saree shop'], applique: ['Pipili applique', 'Chandua work'], crafts: ['Gifts and handicrafts', 'Stone and wood crafts'],
  shells: ['Conch shells', 'Shells and gifts'], brass: ['Brass ware', 'Bell metal ware'], bangles: ['Bangle store', 'Fancy store'],
  fruit: ['Fresh fruits', 'Fruit shop'], vegetables: ['Fresh vegetables'], drinks: ['Cold drinks', 'Lassi and juice'], medicine: ['Medical store', 'Chemist'],
  stationery: ['Book store', 'Stationery and photocopy'], hardware: ['Hardware store', 'Paints and tools'], tailor: ['Tailoring shop', 'Ladies and gents tailor'],
  garments: ['Cloth store', 'Ready made dresses'], footwear: ['Shoe store', 'Shoes and chappals'], mobile: ['Mobile and recharge', 'Mobile accessories'],
  travel: ['Tours and travels', 'Bus and train tickets'], meals: ['Pure veg meals', 'Meals and tiffin'], cycles: ['Cycle store'],
  lodging: ['Rooms to let', 'Lodge'], coaching: ['Tuition classes'], studio: ['Photo and video'], beauty: ['Ladies beauty parlour'], dance: ['Dance school'],
});

/** Metres on the sheet; a board scales its face to fit. */
const CAP = 0.2; // capitals of a main line
const BODY = 0.25; // letter body of a main line in Odia
const SMALL = 0.105; // capitals beside or below a main line in Odia
const MARGIN = 0.05;
const GAP = 0.075;
const PAD = 0.045;
const SPACING = 0.08;
const LONGEST = 4;

const moved = (rings, dx, dy) => rings.map((r) => r.map(([x, y]) => [x + dx, y + dy]));
const box = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

/** A line of words, its ink from x = 0 on, standing on y = 0; y down. `slant` leans it to the right, `narrow` squeezes it. */
function set(shaper, text, size, { slant = 0, narrow = 1, spacing = 0 } = {}) {
  const { rings } = setLine(shaper, text, size, spacing ? { spacing } : {});
  const bent = rings.map((r) => r.map(([x, y]) => [(x + slant * y) * narrow, -y]));
  const all = bent.flat();
  const x0 = Math.min(...all.map((p) => p[0]));
  return { rings: moved(bent, -x0, 0), width: Math.max(...all.map((p) => p[0])) - x0, top: -Math.min(...all.map((p) => p[1])), foot: Math.max(0, ...all.map((p) => p[1])), size };
}

const english = (shaper, text, size, how = {}) => set(shaper, text.toUpperCase(), size, { spacing: SPACING, ...how });

/** Lines below each other. A line may be `label`: cut out of a box of the second colour; or have a `shadow`. */
function pile(lines, { frame = false } = {}) {
  const edge = MARGIN + (frame ? 0.05 : 0);
  const width = Math.max(...lines.map((l) => l.width + (l.label ? 2 * PAD : 0))) + 2 * edge;
  const [ink, second, holes] = [[], [], []];
  let y = edge;
  lines.forEach((l, i) => {
    const around = l.label ? PAD * 0.8 : 0;
    y += (i ? GAP : 0) + around + l.top;
    const x = (width - l.width) / 2;
    const rings = moved(l.rings, x, y);
    if (l.label) {
      second.push(box(x - PAD, y - l.top - around, x + l.width + PAD, y + l.foot + around));
      holes.push(...rings);
    } else {
      ink.push(...rings);
      if (l.shadow) second.push(...moved(rings, l.shadow, l.shadow));
    }
    y += l.foot + around;
  });
  const height = y + edge;
  if (frame) second.push(box(0.022, 0.022, width - 0.022, height - 0.022), [...box(0.036, 0.036, width - 0.036, height - 0.036)].reverse());
  return { width, height, ink, second, holes, main: Math.max(...lines.map((l) => l.size)) };
}

/** A main line with one or two small ones to its right, a bar of the second colour between them. */
function beside(big, small) {
  const across = Math.max(...small.map((l) => l.width));
  const tall = small.reduce((sum, l) => sum + l.top + l.foot, 0) + GAP * 0.8 * (small.length - 1);
  const height = Math.max(big.top + big.foot, tall) + 2 * MARGIN;
  const bar = MARGIN + big.width + GAP * 0.9;
  const ink = moved(big.rings, MARGIN, height / 2 + (big.top - big.foot) / 2);
  let y = (height - tall) / 2;
  for (const l of small) {
    y += l.top;
    ink.push(...moved(l.rings, bar + 0.018 + GAP * 0.9, y));
    y += l.foot + GAP * 0.8;
  }
  return { width: bar + 0.018 + GAP * 0.9 + across + MARGIN, height, ink, second: [box(bar, MARGIN, bar + 0.018, height - MARGIN)], holes: [], main: big.size };
}

/** The same words in two rows of similar length, or in one when there is only one word. */
export function halves(text) {
  const words = text.split(' ');
  let best = [text];
  let least = Infinity;
  for (let i = 1; i < words.length; i++) {
    const pair = [words.slice(0, i).join(' '), words.slice(i).join(' ')];
    const longest = Math.max(...pair.map((p) => p.length));
    if (longest < least) [best, least] = [pair, longest];
  }
  return best;
}

/** What boards of this trade may say in English. */
export const wordings = (trade) => [TRADES[trade].en, ...(ALSO[trade] ?? [])];

/**
 * All faces of one trade, the first ones with Odia where there is a source for it.
 * @param {import('./odia.js').Shaper} shaper @param {string} trade
 */
export function boardFaces(shaper, trade) {
  const [a, b = a, c = b] = wordings(trade);
  const nth = Object.keys(TRADES).indexOf(trade);
  const how = [{}, { slant: 0.2 }, { narrow: 0.84 }, { slant: 0.14, narrow: 0.9 }];
  const style = (i) => how[(nth + i) % how.length];
  const rows = (text, i, extra = {}) => halves(text).map((part) => ({ ...english(shaper, part, CAP, style(i)), ...extra }));
  const faces = [];
  const words = SHOP_WORDS[trade] ?? [];
  for (const [i, { or, en, orSrc }] of words.entries()) {
    const big = (extra = {}) => ({ ...set(shaper, or, BODY, { slant: (nth + i) % 3 === 2 ? 0.14 : 0 }), ...extra });
    const arranged = [
      () => pile([big(), { ...english(shaper, en, SMALL), label: true }]),
      () => beside(big(), halves(en).map((part) => english(shaper, part, SMALL))),
      () => pile([big({ shadow: 0.016 }), english(shaper, en, SMALL)]),
    ];
    // Three faces with Odia for every trade that has a word at all.
    for (const k of words.length === 1 ? [0, 1, 2] : i === 0 ? [0, 1] : [2]) {
      const face = arranged[k]();
      if (face.width <= LONGEST) faces.push({ ...face, text: { or, en }, textSrc: orSrc });
    }
  }
  const alone = (face, en) => faces.push({ ...face, text: { en } });
  alone(pile([english(shaper, a, CAP, style(0))]), a);
  if (a.includes(' ')) alone(pile(rows(a, 1)), a);
  if (b !== a) alone(nth % 2 ? pile(rows(b, 2), { frame: true }) : pile(rows(b, 2, { shadow: 0.016 })), b);
  if (c !== b) alone(pile([english(shaper, c, CAP, style(3))]), c);
  return faces.map((f) => ({ ...f, coded: true, src: 'modelled' }));
}

/** A number that looks drawn by lot, from two whole numbers. */
function lot(n, salt) {
  let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(salt + 1, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return (h ^ (h >>> 15)) >>> 0;
}

/**
 * A face and colours for one board, chosen by `band` alone: four boards of five have Odia where the trade has a word, and the letters
 * come out nearly as large as they can be in this room.
 * @param {Array<object>} faces of the trade, planned
 * @param {{trade: string, width: number, height: number, band?: number, say?: string}} board say: `text.en` of the faces to choose from
 * @returns {{face: object, swatch: number}}
 */
export function chooseBoard(faces, { trade, width, height, band = 0, say }) {
  const among = (list, test) => { const some = list.filter(test); return some.length ? some : list; };
  const mine = say ? among(faces, (face) => face.text.en === say) : faces;
  const kind = among(mine, (face) => Boolean(face.text.or) === Boolean(lot(band, 1) % 5));
  const sized = kind.map((face) => ({ face, size: Math.min(width / face.width, height / face.height) * face.main }));
  const largest = Math.max(...sized.map((s) => s.size));
  const list = sized.filter((s) => s.size >= 0.7 * largest).map((s) => s.face);
  const colours = KEEPS[trade] ?? SWATCHES.map((_, i) => i);
  return { face: list[lot(band, 2) % list.length], swatch: colours[lot(band, 3) % colours.length] };
}
