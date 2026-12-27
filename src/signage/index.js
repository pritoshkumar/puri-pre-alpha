// Bilingual public signs: shaped lettering -> shared atlas -> sign boards with matching colliders.
//
// Usage:
//   const fonts = { odia: new Shaper(new Font(odiaBytes)), latin: new Shaper(new Font(latinBytes)) };
//   const atlas = buildAtlas(fonts, { puri: { string: 'puri', style: 'place' }, ... });
//   const built = buildSign(new MeshBuilder(), atlas.faces.puri, { x, y, z, yaw });
//
// The wording comes from catalogue.js and is sourced. Everything else here (which sign stands where, board sizes,
// colours, English under Odia) is modelled, and every result says so in `src`.

import { STRINGS } from './catalogue.js';
import { fill, setLine } from './raster.js';

export { STRINGS } from './catalogue.js';
export { Font } from './sfnt.js';
export { Shaper } from './odia.js';

/**
 * Modelled styles. Metres; colours are sRGB. `body` is the Odia letter-body height. It follows from the distance a sign is read
 * at and from the smallest size at which the strokes of the font stay apart (legibility.js, tests/signage): the temple's name
 * needs 38 pixels, and a place sign is read from the other side of a street, 8 m away: 0.33 m.
 */
export const STYLES = Object.freeze({
  place: Object.freeze({ body: 0.33, board: 0x1d5c3a, ink: 0xf5f5ee, clearance: 2.2, mount: 'posts' }),
  street: Object.freeze({ body: 0.16, board: 0x1f4a86, ink: 0xf5f5ee, clearance: 2.2, mount: 'posts' }),
  plate: Object.freeze({ body: 0.12, board: 0xf1ead6, ink: 0x23262b, clearance: 2.2, mount: 'wall' }),
});

const LATIN_RATIO = 0.6; // capitals relative to the Odia letter body
export const LATIN_SPACING = 0.08; // capitals on signs are set loose; tight bold capitals run together at a distance
const THICKNESS = 0.03;
const POST_RADIUS = 0.038;
const POST_SIDES = 10;
/** Pixels of the sheet on every side of a face, in its own background: keeps neighbours apart down to mip level 4 for faces with colours
 * of their own. Coded faces all have the same background, no letters and no second colour, and need less. */
const GUTTER = 16;
const CODED_GUTTER = 8;
const gutterOf = (face) => (face.coded ? CODED_GUTTER : GUTTER);

/**
 * Lay out one face. Rings are in metres from the board's top left corner, y down.
 * @param {{odia: import('./odia.js').Shaper, latin: import('./odia.js').Shaper}} fonts
 * @param {{string: keyof typeof STRINGS, style: keyof typeof STYLES}} spec
 */
export function layoutFace(fonts, spec) {
  const text = STRINGS[spec.string];
  const style = STYLES[spec.style];
  if (!text) throw new Error(`Unknown sign string "${spec.string}"`);
  if (!style) throw new Error(`Unknown sign style "${spec.style}"`);
  const odia = setLine(fonts.odia, text.or, style.body);
  const latin = setLine(fonts.latin, text.en, style.body * LATIN_RATIO, { spacing: LATIN_SPACING });
  const margin = style.body * 0.6;
  const gap = style.body * 0.45;
  const inkWidth = (l) => l.ink[2] - l.ink[0];
  const width = Math.max(inkWidth(odia), inkWidth(latin)) + 2 * margin;
  let y = margin;
  const lines = [['or', odia], ['en', latin]].map(([lang, l]) => {
    const left = (width - inkWidth(l)) / 2;
    const h = l.ink[3] - l.ink[1];
    const top = y;
    y += h + gap;
    return {
      lang,
      text: text[lang],
      box: [left, top, left + inkWidth(l), top + h],
      rings: l.rings.map((ring) => ring.map(([px, py]) => [px - l.ink[0] + left, l.ink[3] - py + top])),
    };
  });
  return { ...spec, width, height: y - gap + margin, lines, style, textSrc: text.orSrc, src: 'modelled' };
}

const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toSrgb = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
const channels = (hex) => [16, 8, 0].map((s) => toLinear(((hex >> s) & 255) / 255));

/** Contrast ratio of two sRGB colours as defined by WCAG 2. */
export function contrast(a, b) {
  const [x, y] = [a, b].map((hex) => channels(hex).reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0) + 0.05);
  return Math.max(x, y) / Math.min(x, y);
}

/**
 * @typedef {object} Face lettering on a rectangle
 * @property {number} width  metres @property {number} height
 * @property {Array<{rings: Array<Array<[number, number]>>}>} [lines] outlines in metres from the top left corner, y down
 * @property {{board: number, ink: number}} [style] colours, sRGB
 * @property {boolean} [coded] without colours: `ink`, `second` and `holes` (in the second colour) are lists of outlines, see boards.js
 * @property {number} [density] pixels per metre in the atlas, if it differs from the others
 * @property {[number, number, number, number]} [pixels] x, y, width, height in the atlas, once planned
 * @property {[number, number, number, number]} [uv]     u0, v0, u1, v1; v0 is the top of the lettering
 */

/**
 * Decide where every face goes. Cheap, and the same wherever it is worked out: whoever builds signs needs only this, the
 * image itself is drawn once.
 * @param {Record<string, Face>} faces
 * @param {{pixelsPerMetre?: number, maxSize?: number, head?: number}} [opts] head: rows of pixels left free at the top
 * @returns {{width: number, height: number, faces: Record<string, Face & {key: string}>}}
 */
export function planAtlas(faces, { pixelsPerMetre = 256, maxSize = 4096, head = 0 } = {}) {
  const items = Object.entries(faces).map(([key, face]) => {
    const density = face.density ?? pixelsPerMetre;
    return { key, face, w: Math.ceil(face.width * density), h: Math.ceil(face.height * density), edge: gutterOf(face) };
  });
  // Shelf packing, coded faces first, then tallest first; ties by key so that the result never depends on object order.
  items.sort((a, b) => a.edge - b.edge || b.h - a.h || b.w - a.w || (a.key < b.key ? -1 : 1));
  const align = (n) => Math.ceil(n / 8) * 8;
  const area = items.reduce((sum, i) => sum + (i.w + 2 * i.edge) * (i.h + 2 * i.edge), 0);
  const width = align(Math.max(...items.map((i) => i.w + 2 * i.edge), Math.min(maxSize, Math.sqrt(area) * 1.05)));
  let [x, y, shelf, kind] = [0, head, 0, items[0]?.edge];
  for (const i of items) {
    const w = align(i.w + 2 * i.edge);
    if (x + w > width || i.edge !== kind) [x, y, shelf, kind] = [0, y + shelf, 0, i.edge];
    [i.x, i.y] = [x + i.edge, y + i.edge];
    x += w;
    shelf = Math.max(shelf, align(i.h + 2 * i.edge));
  }
  const height = y + shelf;
  if (width > maxSize || height > maxSize) throw new Error(`Sign atlas needs ${width}x${height}, limit ${maxSize}`);
  const placed = {};
  for (const { key, face, x: fx, y: fy, w, h } of items) {
    placed[key] = { ...face, key, pixels: [fx, fy, w, h], uv: [fx / width, fy / height, (fx + w) / width, (fy + h) / height] };
  }
  return { width, height, faces: placed };
}

/**
 * Draw every face of a plan into one texture for the `sign` material.
 *
 * Row 0 of the result is the TOP of the lettering and corresponds to v = 0. sRGB colour, alpha 1. Coded faces have alpha 0, the share
 * of the letters in red and that of the second colour in green, both encoded like colours, so that they average rightly.
 *
 * @param {ReturnType<typeof planAtlas>} plan
 * @returns {Uint8Array} RGBA
 */
export function drawAtlas({ width, height, faces }) {
  const data = new Uint8Array(width * height * 4);
  const encoded = Uint8Array.from({ length: 1025 }, (_, i) => Math.round(255 * toSrgb(i / 1024)));
  for (const face of Object.values(faces)) {
    const [fx, fy, w, h] = face.pixels;
    const [sx, sy] = [w / face.width, h / face.height];
    const covered = (rings) => fill(rings.map((r) => r.map(([px, py]) => [px * sx, py * sy])), w, h);
    if (face.coded) {
      const [ink, second, holes] = [face.ink, face.second, face.holes].map((rings) => (rings.length ? covered(rings) : null));
      for (let i = 0; i < w * h; i++) {
        const o = ((fy + Math.floor(i / w)) * width + fx + (i % w)) * 4;
        if (ink) data[o] = encoded[Math.round(ink[i] * 1024)];
        if (second) data[o + 1] = encoded[Math.round(second[i] * (1 - (holes?.[i] ?? 0)) * 1024)];
      }
      continue; // the rest of a sheet is background of coded faces already
    }
    const coverage = covered(face.lines.flatMap((l) => l.rings));
    const [board, ink] = [channels(face.style.board), channels(face.style.ink)];
    const shades = Uint8Array.from({ length: 3 * 257 }, (_, i) => Math.round(255 * toSrgb(board[i % 3] + ((ink[i % 3] - board[i % 3]) * Math.floor(i / 3)) / 256)));
    const edge = gutterOf(face);
    for (let py = -edge; py < h + edge; py++) {
      for (let px = -edge; px < w + edge; px++) {
        const inside = px >= 0 && py >= 0 && px < w && py < h;
        const c = 3 * (inside ? Math.round(coverage[py * w + px] * 256) : 0);
        const o = ((fy + py) * width + fx + px) * 4;
        data[o] = shades[c];
        data[o + 1] = shades[c + 1];
        data[o + 2] = shades[c + 2];
        data[o + 3] = 255;
      }
    }
  }
  return data;
}

/** Rows of colours along the upper edge of a sheet that was planned with `head`: swatch i has its three colours below each other. */
export function drawSwatches({ width, data }, swatches, size) {
  swatches.forEach((colours, i) => colours.forEach((colour, row) => {
    for (let y = row * size; y < (row + 1) * size; y++) for (let x = i * size; x < (i + 1) * size; x++) {
      const o = (y * width + x) * 4;
      for (let k = 0; k < 3; k++) data[o + k] = (colour >> (16 - 8 * k)) & 255;
      data[o + 3] = 255;
    }
  }));
}

/** Plan and image of a few signs. @param {Record<string, {string: string, style: string}>} specs keys name the faces */
export function buildAtlas(fonts, specs, opts) {
  const plan = planAtlas(Object.fromEntries(Object.entries(specs).map(([key, spec]) => [key, layoutFace(fonts, spec)])), opts);
  return { ...plan, data: drawAtlas(plan) };
}

/**
 * Stand a sign up. The lettering faces local +z; `at` is the foot of the sign (posts) or the wall point below it (wall),
 * so nothing here decides where signs belong: that is the caller's (modelled) choice.
 *
 * @param {import('../shared/mesh_builder.js').MeshBuilder} mb passed in, so this module needs no path to it
 * @param {object} face from buildAtlas().faces
 * @param {{x: number, y: number, z: number, yaw: number}} at yaw as in mesh_builder.rotationY
 */
export function buildSign(mb, face, { x, y, z, yaw }) {
  const { width, height, style, uv } = face;
  const posts = style.mount === 'posts';
  const back = posts ? POST_RADIUS : 0; // the board hangs in front of its posts, or flat on the wall
  const [y0, y1] = [style.clearance, style.clearance + height];
  const half = width / 2;
  const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
  const world = (lx, lz) => [x + c * lx + s * lz, z - s * lx + c * lz];
  const [u0, v0, u1, v1] = uv;

  mb.push([c, 0, s, x, 0, 1, 0, y, -s, 0, c, z]);
  mb.quad('sign', [-half, y0, back + THICKNESS], [half, y0, back + THICKNESS], [half, y1, back + THICKNESS], [-half, y1, back + THICKNESS], {
    uv: [[u0, v1], [u1, v1], [u1, v0], [u0, v0]],
  });
  mb.box('metal_painted', -half, y0, back, half, y1, back + THICKNESS, { faces: posts ? 'xXyYZ' : 'xXyY', color: style.board });
  const colliders = [];
  const ring = [world(-half, back), world(half, back), world(half, back + THICKNESS), world(-half, back + THICKNESS)];
  colliders.push({ type: 'prism', ring, y0: y + y0, y1: y + y1, tag: 'prop:sign' });
  if (posts) {
    for (const px of [-half * 0.8, half * 0.8]) {
      mb.cylinder('metal_painted', px, 0, 0, y1, POST_RADIUS, POST_RADIUS, POST_SIDES, { color: 0x9a9d9c });
      const [wx, wz] = world(px, 0);
      colliders.push({ type: 'cylinder', x: wx, z: wz, r: POST_RADIUS, y0: y, y1: y + y1, tag: 'prop:sign_post' });
    }
  }
  mb.pop();
  const [lx, lz] = world(0, back + THICKNESS);
  return {
    parts: mb.build(),
    colliders,
    instances: [],
    labels: [{ text: { en: face.lines[1].text, or: face.lines[0].text }, x: lx, y: y + (y0 + y1) / 2, z: lz, kind: 'sign', src: 'modelled' }],
  };
}

/** Height in screen pixels of something `size` metres tall, seen face-on in the middle of the view. */
export function screenPixels(size, distance, { fovY = Math.PI / 3, screenHeight = 1080 } = {}) {
  return (size / distance) * (screenHeight / (2 * Math.tan(fovY / 2)));
}
