// What boards look like: painted sheet with lettering from the sign atlas, bleached, crooked or leaning over the street, with the
// address in Odia at the foot; and hoardings on steel frames. Where they hang is decided in signs.js. The atlas hands over the faces
// through `signs` (see buildBuilding); without it boards are painted but empty, because a face without a place in the atlas would show
// other signs.

import { cross } from './goods.js';
import { findNamedThree } from '../signage/named_three_pilot.js';
import { NAMED_BOOK_PILOT, matchesNamedBook } from '../signage/named_book_pilot.js';
import { B, D, F, L, R, T, average, mix, sideFrame, times } from './pen.js';
import { STRINGS } from '../signage/catalogue.js';
import { TRADES } from './trades.js';
import { lettering } from './weather.js';

const WHITE = 0xffffff;
const SHEET = 'metal_painted';
/** Dust and sun on paint, as a factor. */
const DUST = 0xaaa394;
const aged = (c, old) => times(c, mix(WHITE, DUST, old * 0.6));
/** What a coat of white paint on sheet comes to, see lettering(). */
const PAINT = 0xeae9e5;

/** Paints closer to each other than this (distance in sRGB) are one colour from across the street. */
const ALIKE = 90;
const apart = (a, b) => Math.hypot((a >> 16) - (b >> 16), ((a >> 8) & 255) - ((b >> 8) & 255), (a & 255) - (b & 255));
const loudness = (c) => Math.max(c >> 16, (c >> 8) & 255, c & 255) - Math.min(c >> 16, (c >> 8) & 255, c & 255);
const bright = (c) => 0.21 * (c >> 16) + 0.72 * ((c >> 8) & 255) + 0.07 * (c & 255);

/** Room for the lettering of a board: inside its rim and above the line at its foot. */
function inner({ x0, x1, y0, y1, foot }) {
  const e = Math.min(0.06, (y1 - y0) * 0.12);
  return [x1 - x0 - 2 * e, y1 - y0 - 2 * e - (foot?.h ?? 0)];
}

/**
 * Lettering and colour of a board, the same at every level. Old ones take the least loud of a few sets of colours.
 * @param {import('./signs.js').Board} b @returns {{face: any, board: number}} `face`: null if it has no words
 */
function lookOf(signs, b, address, [width, height] = inner(b)) {
  if (b.shows === 'address') {
    const face = signs?.({ address, band: b.band, width, height }) ?? null;
    return { face, board: face?.board ?? TRADES[b.trade].board };
  }
  let best = null;
  for (let i = 0; i < (b.old > 0.6 ? 4 : b.old > 0.35 ? 2 : 1); i++) {
    const face = signs?.({ trade: b.trade, ...(b.say ? { say: b.say } : {}), band: b.band + i * 101, width, height }) ?? null;
    if (face && (!best || loudness(face.board) < loudness(best.board))) best = face;
  }
  return { face: b.shows === 'words' ? best : null, board: best?.board ?? TRADES[b.trade].board };
}

/** A colour that shows on this board, but not much: what a sign painter puts beside the words. */
const second = (board, band) => (bright(board) > 130 ? [0x8f3b2e, 0x3f5f86, 0x5a4a3a][band % 3] : [0xe9dcb8, 0xd8b25a, 0xcfd6d2][band % 3]);

/** Colours of a pattern on this board, see there: what one sees from below at a parapet is clearer than what one stands in front of. */
const worn = (board, { band, old, kind }) => [0.72, kind === 'parapet' || kind === 'hoarding' ? 0.6 : 0.36].map((k) => aged(mix(board, second(board, band), k), old));

/**
 * Address for the foot of a board: names of places in Odia from the sign atlas, in the first of its colours from `foot.band`
 * on that stands out from the board. @returns {any} a face, or null without the atlas
 */
function addressOf(signs, address, foot, board, width) {
  for (let i = 0; i < 4; i++) {
    const face = signs?.({ address, band: foot.band + i, width, height: foot.h }) ?? null;
    if (!face || apart(face.board, board) > ALIKE) return face;
  }
  return null;
}

/** The band with the address: in the middle, or at the right end of a board that is much longer. */
function addressLine(pen, m, line, x0, x1, y0, y1, z, lift, old) {
  pen.front(m, x0, x1, y0, y1, z, aged(line.board, old), 0.95);
  const w = Math.min(x1 - x0, (line.width * (y1 - y0)) / line.height);
  lettering(pen, line, w < (x1 - x0) * 0.4 ? x1 - 0.03 - w / 2 : (x0 + x1) / 2, (y0 + y1) / 2, w, y1 - y0, z + lift, aged(PAINT, old));
}

/** The place of a line of lettering that nobody can read any more: pale blocks as long as words, or one from far away. */
function ghost(pen, m, band, x0, x1, y0, y1, z, c, near) {
  if (!near) {
    pen.front(m, x0, x1, y0, y1, z, c, 0.95);
    return;
  }
  const gap = (y1 - y0) * 0.45;
  for (let x = x0, i = 0; i < 4 && x < x1 - 0.12; i++) {
    const to = Math.min(x1, x + (x1 - x0) * (0.17 + 0.09 * ((band >>> (8 + 2 * i)) & 3)));
    pen.front(m, x, to, y0, y1, z, c, 0.95);
    x = to + gap;
  }
}

/**
 * Instead of words: a border, a field at one side or below, a disc, and where a line of lettering was. Paint that has outlived what it
 * said. @param {number} c  second colour of the board @param {number} faint  the same, nearly gone
 */
function pattern(pen, m, band, x0, x1, y0, y1, z, c, faint, near = true) {
  const [w, h] = [x1 - x0, y1 - y0];
  const kind = (band >>> 5) % 6;
  let [a, b, low, high] = [x0 + w * 0.12, x1 - w * 0.12, y0 + h * (near ? 0.46 : 0.36), y0 + h * (near ? 0.74 : 0.66)];
  if (kind === 0) {
    if (near) for (const y of [y0 + h * 0.08, y1 - h * 0.08 - 0.025]) pen.front(m, x0 + 0.05, x1 - 0.05, y, y + 0.025, z, c, 0.95);
  } else if (kind === 1) {
    const left = band & 1;
    pen.front(m, left ? x0 : x1 - w * 0.28, left ? x0 + w * 0.28 : x1, y0, y1, z, c, 0.95);
    [a, b] = left ? [x0 + w * 0.35, x1 - w * 0.07] : [x0 + w * 0.07, x1 - w * 0.35];
  } else if (kind === 2) {
    const [r, cx, cy] = [Math.min(h * 0.33, w * 0.2), band & 1 ? x0 + w * 0.2 : x1 - w * 0.2, (y0 + y1) / 2];
    if (near) pen.face(m, Array.from({ length: 10 }, (_, i) => [cx + r * Math.cos((i * Math.PI) / 5), cy + r * Math.sin((i * Math.PI) / 5), z]).flat(), c, 0.95);
    [a, b] = band & 1 ? [cx + r + h * 0.25, x1 - w * 0.06] : [x0 + w * 0.06, cx - r - h * 0.25];
  } else if (kind === 3) {
    pen.front(m, x0, x1, y0, y0 + h * 0.3, z, c, 0.95);
    [low, high] = [y0 + h * 0.5, y0 + h * 0.8];
  }
  // One piece less from far away for those that have a field already.
  if (near || kind === 0 || kind === 2 || kind > 3) ghost(pen, m, band, a, b, low, high, z, faint, near);
  if (near && kind !== 3) ghost(pen, m, band, a + (b - a) * 0.12, b - (b - a) * 0.12, y0 + h * 0.22, y0 + h * 0.32, z, faint, false);
}

/**
 * A board in the current frame, its lettering `lift` in front of it.
 * @returns {{face: any, board: number, line: any}} `line`: face of the address at its foot, if there is one
 */
function sheet(pen, b, faces, signs, address, detail, m = SHEET, src = null) {
  const { x0, x1, y0, y1, z, d, foot, old } = b;
  const named = matchesNamedBook(pen,b,src) ? NAMED_BOOK_PILOT : findNamedThree(pen,b,src);
  const pilot = named ? signs?.({trade:b.trade,namedPilot:named.key,width:inner(b)[0],height:inner(b)[1]}) : null;
  const { face, board } = pilot ? {face:pilot,board:pilot.board} : lookOf(signs, b, address);
  const up = foot?.h ?? 0;
  const c = aged(board, old);
  pen.box(m, x0, x1, y0, y1, z, z + d, c, faces, 0.95);
  const zf = z + d + 0.003;
  const line = foot ? addressOf(signs, address, foot, board, x1 - x0 - 0.024) : null;
  if (line) addressLine(pen, m, line, x0 + 0.012, x1 - 0.012, y0 + 0.012, y0 + up, zf, 0.002, old);
  else if (foot) pen.front(m, x0 + 0.012, x1 - 0.012, y0 + 0.012, y0 + up, zf, aged(second(board, b.band), old), 0.95);
  if (face) {
    const [w, h] = inner(b);
    lettering(pen, face, (x0 + x1) / 2, (y0 + y1 + up) / 2, w, h, zf + 0.002, aged(PAINT, old));
    if (detail < 2 && !foot && b.band & 64) for (const y of [y0 + 0.02, y1 - 0.034]) pen.front(m, x0 + 0.02, x1 - 0.02, y, y + 0.014, zf, aged(second(board, b.band), old), 0.95);
  } else if (detail < 3 || b.kind === 'parapet') pattern(pen, m, b.band, x0 + 0.012, x1 - 0.012, y0 + (up || 0.012), y1 - 0.012, zf, ...worn(board, b), detail < 2 || b.kind === 'parapet');
  return { face, board, line };
}

/** A board that hangs crooked, or leans over the street on two brackets. */
function hang(pen, b, draw) {
  if (b.roll || b.nod) pen.crooked((b.x0 + b.x1) / 2, b.y0, b.roll ?? 0, b.nod ?? 0, draw);
  else draw();
}

/** What the address lines of the atlas say. */
const ADDRESS = {
  danda: { en: 'Grand Road, Puri', or: `${STRINGS.bada_danda.or}, ${STRINGS.puri.or}` },
  chakratirtha: { en: 'Chakratirtha Road, Puri', or: `${STRINGS.chakratirtha_road.or}, ${STRINGS.puri.or}` },
  puri: { en: 'Puri', or: STRINGS.puri.or },
};

/**
 * What a board says, for whoever looks at it: its words, or the address, if there is nothing else on it to read. That it names an
 * address, and which, is modelled; how the names of the places are spelt is official.
 * @param {{trade: string, shows?: string, say?: string | null, x0: number, x1: number, y0: number, y1: number, z: number, d: number}} b
 */
export function label(pen, out, b, { board, face, line = null }, src, address) {
  const words = (b.shows ?? 'words') === 'words';
  if (!out || !(words || b.shows === 'address' || line)) return;
  const f = pen.f;
  const { trade, x0, x1, y0, y1 } = b;
  const [cx, cy, z] = [(x0 + x1) / 2, (y0 + y1) / 2, b.z + b.d];
  const { en, or } = words ? (face?.text ?? { en: b.say ?? TRADES[trade].en }) : ADDRESS[address];
  out.labels.push({
    kind: 'sign', text: { en, ...(or ? { or } : {}) }, trade, src,
    x: f.ox + f.ux * cx + f.nx * z, y: cy, z: f.oz + f.uz * cx + f.nz * z, yaw: Math.atan2(f.nx, f.nz),
    w: x1 - x0, h: y1 - y0, board, ink: face?.pilotInk ?? TRADES[trade].ink, placed: face !== null,
    ...(face?.nameIdentity ? {nameIdentity:face.nameIdentity} : {}),
    ...(line ? { address: { key: address, src: 'modelled', spelling: 'official' } } : {}),
  });
}

/**
 * One board of a shop or of the house, close by.
 * @param {import('./signs.js').Board} b @param {{src: string, address: string}} env
 * @param {(draw: () => void) => void} inside  for boards in the opening of a shop: puts them into the light of the room
 */
export function drawBoard(pen, b, detail, out, { src, address }, signs, inside = (draw) => draw()) {
  const f = pen.f;
  const { x0, x1, y0, y1, z, d } = b;
  const all = F | L | R | T | D;
  switch (b.kind) {
    case 'fascia':
      hang(pen, b, () => {
        const what = sheet(pen, b, all, signs, address, detail, SHEET, src);
        // An emblem that says as much as the lettering.
        if (b.trade === 'medicine' && x1 - x0 > 1.6) {
          // The exact fictional Aloka fascia has two nearly full-width lines. Keep both green emblems
          // in its existing unused lower corners, safely outside the complete native mask quad.
          const aloka = what.face?.nameIdentity === 'fictional_modelled' && findNamedThree(pen,b,src)?.key === 'pilot:pharmacy_aloka';
          if (aloka) {
            for (const x of [x0 + 0.13, x1 - 0.13]) cross(pen, x, y0 + 0.068, z + d + 0.007, 0.048, 0x1f8a45);
          } else for (const x of [x0 + (y1 - y0) * 0.36, x1 - (y1 - y0) * 0.36]) cross(pen, x, (y0 + y1 + (b.foot?.h ?? 0)) / 2, z + d + 0.007, (y1 - y0) * 0.2, 0x1f8a45);
        }
        label(pen, out, b, what, src, address);
      });
      if (detail < 1 && (b.nod > 0.02 || z > 0.02)) for (const x of [x0 + 0.12, x1 - 0.12]) pen.wire([x, y1 - 0.05, 0, x, y1 - 0.05, z + (b.nod ?? 0) * (y1 - y0)], 0.012, 0x5c6165, 0.8);
      break;
    case 'plate':
      inside(() => {
        label(pen, out, b, sheet(pen, b, all, signs, address, detail, SHEET, src), src, address);
        if (detail < 2) for (const x of [x0 + 0.05, x1 - 0.05]) pen.front('rubber', x - 0.004, x + 0.004, y1, y1 + 0.12, z + d, WHITE, 0.9);
      });
      break;
    case 'banner':
      label(pen, out, b, sheet(pen, b, z > 0.1 ? all | B : all, signs, address, detail, 'plastic', src), src, address);
      break;
    case 'parapet':
      hang(pen, b, () => label(pen, out, b, sheet(pen, b, all | B, signs, address, detail, SHEET, src), src, address));
      break;
    case 'blade': {
      const mid = (x0 + x1) / 2;
      for (const y of [y0 + 0.08, y1 - 0.08]) pen.rod(SHEET, mid, y, 0, mid, y, z + 0.02, 0.012, 3, 0x5c6165, 0.85);
      pen.box(SHEET, x0, x1, y0, y1, z, z + d, 0x6d7276, F | T | D, 0.95);
      for (const side of [-1, 1]) {
        pen.frame(side < 0 ? sideFrame(f, x0 - 0.001, z, -1) : sideFrame(f, x1 + 0.001, z + d, 1));
        const flat = { ...b, x0: 0, x1: d, z: 0, d: 0 };
        if (b.trade === 'medicine') {
          pen.front(SHEET, 0, d, y0, y1, 0, 0xf1f1ec, 0.95);
          cross(pen, d / 2, (y0 + y1) / 2, 0.004, Math.min(d, y1 - y0) * 0.36, 0x1f8a45);
        } else label(pen, out, flat, sheet(pen, flat, F, signs, address, detail), src, address);
      }
      pen.frame(f);
      break;
    }
    default:
  }
}

/** A plate on the front of a counter. */
export function drawCounterPlate(pen, b, o, detail, out, { src, address }, signs) {
  const mid = (o.x0 + o.x1) / 2;
  const w = Math.min(1.1, (o.x1 - o.x0) * 0.52);
  const plate = { ...b, x0: mid - w / 2, x1: mid + w / 2, y1: b.y1 - 0.12, z: -0.098, d: 0.012 };
  label(pen, out, plate, sheet(pen, plate, F | T, signs, address, detail, 'plastic'), src, address);
}

/** The same board from across a square: flat, with its words. `off`: how far in front of the wall flat things stand there. */
export function drawBoardFlat(pen, b, off, address, signs) {
  if (b.kind === 'plate' || b.kind === 'counter' || b.kind === 'blade') return;
  const { x0, x1, y0, y1, foot, old } = b;
  const z = Math.max(off, b.z + b.d);
  const { face, board } = lookOf(signs, b, address);
  const up = foot?.h ?? 0;
  pen.front(SHEET, x0, x1, y0 + up, y1, z, aged(board, old), 0.95);
  if (face) {
    const [w, h] = inner(b);
    lettering(pen, face, (x0 + x1) / 2, (y0 + y1 + up) / 2, w, h, z + 0.05, aged(PAINT, old));
  } else if (b.kind === 'parapet' || b.band & 32) pattern(pen, SHEET, b.band, x0, x1, y0 + up, y1, z + 0.03, ...worn(board, b), false);
  if (!foot) return;
  const line = addressOf(signs, address, foot, board, x1 - x0 - 0.024);
  if (line) addressLine(pen, SHEET, line, x0, x1, y0, y0 + up, z, 0.05, old);
  else pen.front(SHEET, x0, x1, y0, y0 + up, z, aged(second(board, b.band), old), 0.95);
}

/** A board as one colour, for the longest views. */
export function toneOfBoard(signs, b, address) {
  const { face, board } = lookOf(signs, b, address);
  return aged(face ? average(board, second(board, b.band), 0.16) : board, b.old);
}

/** Colour of the band at the foot of a board, likewise. */
export function footTone(signs, b, address) {
  const { board } = lookOf(signs, b, address);
  return aged(addressOf(signs, address, b.foot, board, b.x1 - b.x0 - 0.024)?.board ?? second(board, b.band), b.old);
}

/**
 * Hoarding on the roof, in the frame of the main wall: posts with struts behind them, rails, and the sheet, if there is one.
 * @param {any} b from hoardingOf() @param {{labels: any[]} | null} out
 */
export function drawHoarding(pen, b, lod, address, signs, out = null) {
  const { x0, x1, z0, z1, y0, y1, low, rust } = b;
  const z = z1 - 0.06;
  const empty = b.shows === 'empty';
  const board = { ...b, y0: low, foot: null };
  if (lod === 2) {
    if (empty) return;
    pen.front(SHEET, x0, x1, low, y1, z, toneOfBoard(signs, board, address), 0.95);
    pen.back('metal_sheet', x0, x1, low, y1, z, 0x8f8d86, 0.8);
    return;
  }
  const near = lod === 0;
  const n = Math.max(2, Math.round((x1 - x0) / (near ? 1.5 : 2.4)));
  const t = near ? 0.035 : 0.045;
  /** A bar that is seen from both sides; from across a square it is a line. */
  const bar = (a0, a1, b0, b1, zb) => {
    const lying = a1 - a0 > b1 - b0;
    if (near) return pen.box(SHEET, a0, a1, b0, b1, zb - 0.05, zb, rust, lying ? F | B | T | D : F | B | L | R, 0.95);
    const [xm, ym] = [(a0 + a1) / 2, (b0 + b1) / 2];
    return pen.wire(lying ? [a0, ym, zb, a1, ym, zb] : [xm, b0, zb, xm, b1, zb], t, rust, 0.95);
  };
  for (let i = 0; i <= n; i++) {
    const x = x0 + t + ((x1 - x0 - 2 * t) * i) / n;
    bar(x - t, x + t, y0, empty || near ? y1 : low, z - 0.02);
    if (near) pen.rod(SHEET, x, y0, z0 + 0.05, x, y0 + (y1 - y0) * 0.72, z - 0.08, 0.022, 4, rust, 0.9);
  }
  const rails = empty ? [0, 0.25, 0.5, 0.75, 1] : near ? [0, 0.5, 1] : [];
  for (const v of rails) bar(x0, x1, low + (y1 - low) * v - t, low + (y1 - low) * v + t, z + (empty ? 0.03 : -0.07));
  if (near) pen.rod(SHEET, x0 + 0.05, y0 + 0.05, z - 0.05, x0 + (x1 - x0) / n, low, z - 0.05, 0.018, 4, rust, 0.9);
  if (empty) {
    if (!near || !(b.band & 3)) return;
    // What the wind has left of the last sheet.
    const [w, h] = [x1 - x0, y1 - low];
    const at = b.band & 4 ? x0 : x1 - w * 0.3;
    pen.face('fabric', [at, low + h * 0.42, z + 0.05, at + w * 0.16, low + h * 0.2, z + 0.07, at + w * 0.3, low + h * 0.55, z + 0.05, at + w * 0.3, y1, z + 0.04, at, y1, z + 0.04], aged(0xc9c2b0, b.old), 0.95);
    return;
  }
  const { face, board: c } = lookOf(signs, board, address);
  pen.box(SHEET, x0, x1, low, y1, z, z + 0.03, aged(c, b.old), near ? F | L | R | T | D : F, 0.95);
  pen.back('metal_sheet', x0, x1, low, y1, z - 0.004, 0x8f8d86, 0.7, 0.85);
  label(pen, out, { ...board, z, d: 0.03 }, { face, board: c }, 'modelled', address);
  if (face) {
    const [w, h] = inner(board);
    lettering(pen, face, (x0 + x1) / 2, (low + y1) / 2, w * 0.94, h * 0.86, z + 0.05, aged(PAINT, b.old));
  } else pattern(pen, SHEET, b.band, x0 + 0.02, x1 - 0.02, low + 0.02, y1 - 0.02, z + 0.04, ...worn(c, b), near);
}
