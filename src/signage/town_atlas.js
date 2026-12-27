// All lettering of the town on one sheet: public signs, generic trades over shops (boards.js), notices on landmarks. The wording comes
// from catalogue.js (published Odia and English), boards.js, src/arch/trades.js and src/landmarks/notices.js; that a sign hangs where
// it hangs is modelled. No sign carries the name of a real business, and only Odia that was read on a cited page is painted.

import { TRADES } from '../arch/trades.js';
import { NAMED_THREE_PILOTS, addNamedThreeFaces } from './named_three_pilot.js';
import { NAMED_BOOK_PILOT, addNamedBookFace } from './named_book_pilot.js';
import { NOTICES } from '../landmarks/notices.js';
import { boardFaces, chooseBoard } from './boards.js';
import { LATIN_SPACING, STRINGS, contrast, drawAtlas, drawSwatches, layoutFace, planAtlas } from './index.js';
import { setLine } from './raster.js';
import { SWATCH, SWATCHES, inColours } from './swatches.js';

/** Which public signs exist, as [string, style]. */
const PUBLIC = [
  ['puri', 'place'], ['jagannath_temple', 'place'], ['gundicha_temple', 'place'], ['railway_station', 'place'],
  ['bada_danda', 'street'], ['bada_danda', 'plate'], ['chakratirtha_road', 'street'], ['chakratirtha_road', 'plate'],
];
/** Pixels per metre: letters are painted as sharp as one sees them from the distance at which they fill the view. */
const DENSITY = { place: 140, street: 230, plate: 256, trade: 190, stand: 256, notice: 340, address: 420 };

const TRADE_CAP = 0.2; // metres of a capital in the atlas; boards scale the face to fit
/** Boards where the model ends (src/street/limits.js, flyover.js). They speak of the model, not of Puri. */
const LIMITS = { end: ['The modelled part', 'of Puri ends here'], flyover: ['The flyover', 'is not modelled'] };
const LIMIT_STYLE = { board: 0xf0c020, ink: 0x201c18 };
/** Boards of the vehicle stand at the station (src/street/station.js). No fares: none have been looked up. */
const STANDS = { autos: 'Auto rickshaw stand', totos: 'E-rickshaw stand', fares: 'Fares: please ask at the stand' };
const STAND_STYLE = { board: 0x1f4b82, ink: 0xf2f2ec };
/** Boards along the Parikrama corridor (src/landmarks/corridor.js), MODELLED: such boards in Odia and English were seen on a
 * photograph, but which one was not noted. The Odia line is left out until somebody fluent has compared it. */
const WALK = 'Parikrama Marg';
const WALK_STYLE = { board: 0x5a4030, ink: 0xf3ecdc };

/** Address line at the foot of a shop board: names of places in Odia, as published (catalogue.js). That a board has one is modelled. */
const ADDRESSES = { danda: ['bada_danda', 'puri'], chakratirtha: ['chakratirtha_road', 'puri'], puri: ['puri'] };
const BANDS = [
  { board: 0xa81f28, ink: 0xf7f3e6 }, { board: 0x1f4b82, ink: 0xf7f3e6 }, { board: 0xefc22e, ink: 0x23262b }, { board: 0xf4efe2, ink: 0x1d3f74 },
];
const ADDRESS_BODY = 0.1; // metres; boards scale the face to fit

/** Room for the text of a notice, as src/landmarks/ornament.js paints it (BOARD, less its frame). */
const PAPER = Object.freeze({ width: 1.88, height: 1.13, colour: 0xf4eedc, ink: 0x3a2a20 });

/** One line whose ink starts at x = 0 and whose capitals stand on y = 0; y down. */
function line(shaper, text, cap, spacing = LATIN_SPACING) {
  const l = setLine(shaper, text, cap, { spacing });
  return { width: l.ink[2] - l.ink[0], rings: l.rings.map((r) => r.map(([x, y]) => [x - l.ink[0], -y])) };
}

const moved = ({ rings }, dx, dy) => ({ rings: rings.map((r) => r.map(([x, y]) => [x + dx, y + dy])) });

/** Centred capitals, one row per entry. */
function plainFace(shaper, rows, { board, ink }) {
  const lines = rows.map((text) => line(shaper, text.toUpperCase(), TRADE_CAP));
  const margin = TRADE_CAP * 0.3;
  const pitch = TRADE_CAP * 1.5;
  const width = Math.max(...lines.map((l) => l.width)) + 2 * margin;
  return {
    width, height: pitch * (rows.length - 1) + TRADE_CAP + 2 * margin, density: DENSITY.stand, style: { board, ink }, src: 'modelled',
    lines: lines.map((l, i) => moved(l, (width - l.width) / 2, margin + TRADE_CAP + i * pitch)),
  };
}

/** Names of places in a row with commas between them, each set by itself, exactly as it was checked. */
function addressFace(shaper, strings, style) {
  const rings = [];
  let x = 0;
  strings.forEach((key, i) => {
    for (const [text, gap] of i ? [[',', 0.12], [STRINGS[key].or, 0.42]] : [[STRINGS[key].or, 0]]) {
      const part = moved(line(shaper, text, ADDRESS_BODY, 0), x + gap * ADDRESS_BODY, 0);
      rings.push(...part.rings);
      x = Math.max(...part.rings.flat().map(([px]) => px));
    }
  });
  const heights = rings.flat().map(([, y]) => y);
  const [top, foot] = [Math.min(...heights), Math.max(...heights)];
  const margin = ADDRESS_BODY * 0.22;
  return {
    width: x + 6 * margin, height: foot - top + 2 * margin, density: DENSITY.address, style, src: 'modelled',
    textSrc: strings.map((key) => STRINGS[key].orSrc), lines: [moved({ rings }, 3 * margin, margin - top)],
  };
}

/** A heading and running text on a notice, as large as the paper allows. */
function noticeFace(shaper, [heading, ...text]) {
  const { width, height, colour, ink } = PAPER;
  const inner = width - 0.16;
  const wrap = (words, cap) => {
    const rows = [''];
    for (const word of words.split(' ')) {
      const longer = rows.at(-1) ? `${rows.at(-1)} ${word}` : word;
      if (rows.at(-1) && line(shaper, longer, cap, 0.03).width > inner) rows.push(word);
      else rows[rows.length - 1] = longer;
    }
    return rows;
  };
  for (let cap = 0.075; cap > 0.02; cap *= 0.94) {
    const head = Math.min(cap * 1.5, (inner / line(shaper, heading, 1).width));
    const rows = text.map((t) => wrap(t, cap));
    const total = head + rows.reduce((sum, r) => sum + r.length * cap * 1.75 + cap * 0.7, cap * 0.9);
    if (total > height - 0.16) continue;
    const lines = [];
    let y = (height - total) / 2 + head;
    const put = (what) => lines.push(moved(what, (width - what.width) / 2, y));
    put(line(shaper, heading, head));
    y += cap * 0.9;
    for (const r of rows) {
      y += cap * 0.7;
      for (const row of r) {
        y += cap * 1.75;
        put(line(shaper, row, cap, 0.03));
      }
    }
    return { width, height, density: DENSITY.notice, style: { board: colour, ink }, lines, src: 'modelled', cap };
  }
  throw new Error(`Notice "${heading}" does not fit its board`);
}

/** @param {import('./odia.js').Shaper} shaper of a font that has both scripts */
export function townFaces(shaper) {
  const fonts = { odia: shaper, latin: shaper };
  const faces = {};
  for (const [string, style] of PUBLIC) faces[`${style}:${string}`] = { ...layoutFace(fonts, { string, style }), density: DENSITY[style] };
  for (const trade of Object.keys(TRADES)) boardFaces(shaper, trade).forEach((face, i) => { faces[`trade:${trade}:${i}`] = { ...face, density: DENSITY.trade }; });
  for (const [key, strings] of Object.entries(ADDRESSES)) BANDS.forEach((band, i) => { faces[`address:${key}:${i}`] = addressFace(shaper, strings, band); });
  for (const [key, rows] of Object.entries(LIMITS)) faces[`limit:${key}`] = plainFace(shaper, rows, LIMIT_STYLE);
  for (const [key, text] of Object.entries(STANDS)) faces[`stand:${key}`] = plainFace(shaper, [text], STAND_STYLE);
  faces['place:parikrama_marg'] = { ...plainFace(shaper, WALK.split(' '), WALK_STYLE), src: 'modelled' };
  for (const [key, { en }] of Object.entries(NOTICES)) faces[`notice:${key}`] = noticeFace(shaper, en);
  return faces;
}

export class TownSigns {
  /** @param {import('./odia.js').Shaper} shaper */
  constructor(shaper) {
    this.plan = addNamedThreeFaces(addNamedBookFace(planAtlas(townFaces(shaper), { maxSize: 4096, head: 3 * SWATCH }),shaper),shaper);
    /** For buildSign(): 'place:puri', 'street:bada_danda', ... */
    this.faces = this.plan.faces;
    /** The faces of every trade. @type {Map<string, any[]>} */
    this.boards = new Map(Object.keys(TRADES).map((trade) => [trade, Object.values(this.faces).filter((f) => f.key.startsWith(`trade:${trade}:`))]));
    /**
     * For src/arch: lettering for a board with room for width x height metres. `band` is any whole number: it decides on words,
     * arrangement and colours, and the same number always gives the same. `say` settles the words: the English text of a face. With
     * `address` ('danda', 'chakratirtha' or 'puri') an address line in Odia instead, in one of several colours.
     * @returns {{uv: [number, number, number, number], width: number, height: number, board: number, text?: {en: string, or?: string}} | null}
     *   uv may lie outside 0..1, because u also says which colours. board: colour of the board. text: what it says
     */
    this.forShop = ({ trade, width, height, address = null, band = 0, say, namedPilot = null }) => {
      const pilot = [NAMED_BOOK_PILOT,...NAMED_THREE_PILOTS].find(p=>p.key===namedPilot&&p.trade===trade);
      if (pilot) {
        const face = this.faces[namedPilot], swatch = pilot.swatch;
        return {uv:inColours(face.uv,swatch),width:face.width,height:face.height,board:SWATCHES[swatch][0],text:face.text,pilotInk:SWATCHES[swatch][1],nameIdentity:face.nameIdentity};
      }
      if (address) {
        const face = this.faces[`address:${address}:${Math.abs(band) % BANDS.length}`] ?? null;
        return face && { uv: face.uv, width: face.width, height: face.height, board: face.style.board };
      }
      const faces = this.boards.get(trade);
      if (!faces) return null;
      const { face, swatch } = chooseBoard(faces, { trade, width, height, band, say });
      return { uv: inColours(face.uv, swatch), width: face.width, height: face.height, board: SWATCHES[swatch][0], text: face.text };
    };
  }

  /** The sheet itself. @returns {Uint8Array} RGBA, sRGB */
  draw() {
    const data = drawAtlas(this.plan);
    drawSwatches({ width: this.plan.width, data }, SWATCHES, SWATCH);
    return data;
  }

  /**
   * Lettering for the notices among some labels: they carry the middle of the paper and the direction it faces.
   * @param {import('../shared/mesh_builder.js').MeshBuilder} mb @param {any[]} labels
   */
  letterNotices(mb, labels) {
    for (const { kind, notice, x, y, z, yaw } of labels) {
      const face = kind === 'notice' && this.faces[`notice:${notice}`];
      if (!face) continue;
      const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
      const [u0, v0, u1, v1] = face.uv;
      const [w, h, d] = [face.width / 2, face.height / 2, 0.008];
      const at = (lx, ly) => [x + c * lx + s * d, y + ly, z - s * lx + c * d];
      mb.quad('sign', at(-w, -h), at(w, -h), at(w, h), at(-w, h), { uv: [[u0, v1], [u1, v1], [u1, v0], [u0, v0]] });
    }
  }
}

export { STRINGS, contrast };
