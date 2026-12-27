// Generic trades for shopfronts. The signage work turns `en` into lettering; no sign carries the name of a real business.
// Which trade stands where, and what each shows of its goods, is modelled; words.js deals them out along the streets.

/**
 * What a shop of a trade shows, by where it is; the drawing is in goods.js.
 * @typedef {object} Show
 * @property {string | null} back  on the back wall
 * @property {string} counter
 * @property {string | null} hang  from the lintel
 * @property {string[]} out        on the platform in front, most typical first
 *
 * `where`: how common shops of this trade are in each zone. Firms on upper floors have `above` instead and nothing to show: all
 * one sees of them is the large board on the house.
 *
 * @type {Record<string, {en: string, board: number, ink: number, show?: Show, where?: Record<string, number>, above?: Record<string, number>}>}
 */
export const TRADES = Object.freeze({
  general: {
    en: 'General store', board: 0xb8322a, ink: 0xfff3cf, where: { grand_road: 2, old_town: 5, beach: 3, town: 6 },
    show: { back: 'packets', counter: 'jars', hang: 'packets', out: ['sacks', 'cooler', 'crates'] },
  },
  sweets: {
    en: 'Sweets', board: 0xd98a1f, ink: 0x5a1410, where: { grand_road: 3, old_town: 3, beach: 2, town: 2 },
    show: { back: 'trays', counter: 'sweets', hang: 'toran', out: ['stove', 'piles'] },
  },
  khaja: {
    en: 'Khaja and sweets', board: 0x8f2f1f, ink: 0xffe08a, where: { grand_road: 5, old_town: 2, beach: 1.4, town: 0.3 },
    show: { back: 'cartons', counter: 'khaja', hang: 'toran', out: ['piles', 'baskets'] },
  },
  tea: {
    en: 'Tea and snacks', board: 0x2f6e50, ink: 0xffffff, where: { grand_road: 2, old_town: 4, beach: 4, town: 4 },
    show: { back: 'jars', counter: 'tea', hang: 'snacks', out: ['bench', 'stove', 'stools'] },
  },
  puja: {
    en: 'Puja items', board: 0xb63a28, ink: 0xffe9a8, where: { grand_road: 5, old_town: 4, beach: 0.5, town: 0.6 },
    show: { back: 'puja', counter: 'offerings', hang: 'garlands', out: ['flowers', 'baskets'] },
  },
  garlands: {
    en: 'Flowers and garlands', board: 0x2f5f28, ink: 0xffd75e, where: { grand_road: 3, old_town: 2, beach: 0.2, town: 0.4 },
    show: { back: 'ropes', counter: 'petals', hang: 'garlands', out: ['flowers', 'baskets'] },
  },
  textiles: {
    en: 'Handloom and sarees', board: 0x7a2348, ink: 0xffeec9, where: { grand_road: 5, old_town: 2.4, beach: 2.4, town: 1.6 },
    show: { back: 'cloth', counter: 'cloth', hang: 'sarees', out: ['rolls'] },
  },
  applique: {
    en: 'Applique work', board: 0x244f8f, ink: 0xffe14d, where: { grand_road: 3, old_town: 0.8, beach: 1.6, town: 0.1 },
    show: { back: 'cloth', counter: 'cloth', hang: 'lanterns', out: ['umbrella', 'rolls'] },
  },
  crafts: {
    en: 'Handicrafts', board: 0x8a5a22, ink: 0xfff3d8, where: { grand_road: 4, old_town: 2.6, beach: 3, town: 0.5 },
    show: { back: 'crafts', counter: 'crafts', hang: 'pieces', out: ['baskets', 'pots'] },
  },
  shells: {
    en: 'Shell craft', board: 0x2c6f8f, ink: 0xffffff, where: { grand_road: 1, old_town: 0.4, beach: 3.4, town: 0.1 },
    show: { back: 'shells', counter: 'shells', hang: 'shells', out: ['baskets'] },
  },
  brass: {
    en: 'Brass and bell metal', board: 0x5a3a1a, ink: 0xffdf8a, where: { grand_road: 3, old_town: 1.8, beach: 0.4, town: 0.5 },
    show: { back: 'brass', counter: 'brass', hang: 'bells', out: ['pots'] },
  },
  bangles: {
    en: 'Bangles and cosmetics', board: 0xb23a78, ink: 0xffffff, where: { grand_road: 2.4, old_town: 2, beach: 0.7, town: 1.2 },
    show: { back: 'bangles', counter: 'case', hang: 'ribbons', out: ['rack'] },
  },
  fruit: {
    en: 'Fruits', board: 0x3b8036, ink: 0xffffff, where: { grand_road: 1, old_town: 1.4, beach: 1, town: 1.6 },
    show: { back: 'stock', counter: 'fruit', hang: 'bananas', out: ['fruit', 'crates'] },
  },
  vegetables: {
    en: 'Vegetables', board: 0x467f35, ink: 0xffffff, where: { grand_road: 0.2, old_town: 2, beach: 0.3, town: 2 },
    show: { back: 'stock', counter: 'vegetables', hang: 'scales', out: ['vegetables', 'sacks'] },
  },
  drinks: {
    en: 'Juice and cold drinks', board: 0xb53a14, ink: 0xfff4d0, where: { grand_road: 1.6, old_town: 1.2, beach: 3, town: 1.2 },
    show: { back: 'bottles', counter: 'juice', hang: 'packets', out: ['cooler', 'crates'] },
  },
  medicine: {
    en: 'Medicines', board: 0xf1f1ec, ink: 0x1f7a3d, where: { grand_road: 1, old_town: 1.2, beach: 1, town: 1.8 },
    show: { back: 'boxes', counter: 'pharmacy', hang: null, out: ['scale'] },
  },
  stationery: {
    en: 'Books and stationery', board: 0x23508e, ink: 0xffffff, where: { grand_road: 1, old_town: 1.4, beach: 0.3, town: 1.6 },
    show: { back: 'books', counter: 'case', hang: 'bags', out: ['rack'] },
  },
  hardware: {
    en: 'Hardware and paints', board: 0x1f4e79, ink: 0xffe14d, where: { grand_road: 0.3, old_town: 1.2, beach: 0.3, town: 2 },
    show: { back: 'tins', counter: 'plain', hang: 'buckets', out: ['tins', 'pipes'] },
  },
  tailor: {
    en: 'Tailor', board: 0x3a4a6b, ink: 0xffffff, where: { grand_road: 0.4, old_town: 1.8, beach: 0.4, town: 1.6 },
    show: { back: 'cloth', counter: 'sewing', hang: 'garments', out: ['rolls'] },
  },
  garments: {
    en: 'Readymade garments', board: 0x5b2a6e, ink: 0xffffff, where: { grand_road: 1.4, old_town: 1.4, beach: 1.2, town: 1.4 },
    show: { back: 'cloth', counter: 'cloth', hang: 'garments', out: ['rack'] },
  },
  footwear: {
    en: 'Footwear', board: 0x8f2a24, ink: 0xffffff, where: { grand_road: 1, old_town: 1, beach: 0.5, town: 1.2 },
    show: { back: 'shoes', counter: 'shoes', hang: 'sandals', out: ['shoes'] },
  },
  mobile: {
    en: 'Mobile repair', board: 0x1f63a8, ink: 0xffffff, where: { grand_road: 0.7, old_town: 1.4, beach: 0.8, town: 2 },
    show: { back: 'covers', counter: 'phones', hang: 'posters', out: ['board'] },
  },
  travel: {
    en: 'Travel and tickets', board: 0x1c7a8c, ink: 0xffffff, where: { grand_road: 1.2, old_town: 0.6, beach: 3, town: 0.7 },
    show: { back: 'views', counter: 'desk', hang: 'posters', out: ['board', 'chairs'] },
  },
  meals: {
    en: 'Vegetarian meals', board: 0x2d7d46, ink: 0xfff6d0, where: { grand_road: 2.4, old_town: 1.6, beach: 3, town: 1.6 },
    show: { back: 'menu', counter: 'kitchen', hang: null, out: ['stove', 'bench'] },
  },
  cycles: {
    en: 'Cycle repair', board: 0x4a4a4a, ink: 0xffffff, where: { grand_road: 0.1, old_town: 0.8, beach: 0.3, town: 1.4 },
    show: { back: 'tins', counter: 'plain', hang: 'tyres', out: ['tyres', 'tins'] },
  },
  lodging: { en: 'Boarding and lodging', board: 0xf0e9d4, ink: 0x9c1f1f, above: { grand_road: 5, old_town: 3, beach: 6, town: 1.4 } },
  coaching: { en: 'Coaching classes', board: 0xefc42e, ink: 0x1d2a6b, above: { grand_road: 1.4, old_town: 2, beach: 0.8, town: 4 } },
  studio: { en: 'Photo studio', board: 0x23232b, ink: 0xffd23c, above: { grand_road: 2, old_town: 2, beach: 2, town: 2 } },
  beauty: { en: 'Beauty parlour', board: 0x962e74, ink: 0xffffff, above: { grand_road: 1, old_town: 1.4, beach: 1.4, town: 3 } },
  dentist: { en: 'Dental clinic', board: 0x1c6a98, ink: 0xffffff, above: { grand_road: 1, old_town: 1.2, beach: 0.8, town: 2.4 } },
  dance: { en: 'Odissi dance classes', board: 0x7a2a22, ink: 0xffe2a0, above: { grand_road: 1.4, old_town: 2, beach: 1, town: 1 } },
});

const tables = {};
const tableOf = (what, zone) => (tables[`${what} ${zone}`] ??= Object.keys(TRADES).filter((key) => TRADES[key][what]).map((key) => [key, TRADES[key][what][zone] ?? 1]));

/** A trade for a zone; `beside` are the trades next door, which it does not repeat. */
export function pickTrade(rng, zone, beside = []) {
  const table = tableOf('where', zone);
  return rng.weighted(beside.length ? table.filter(([key]) => !beside.includes(key)) : table);
}

