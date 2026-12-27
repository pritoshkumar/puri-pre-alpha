// Every material of the world: physical definition and procedural texture set. Pure JavaScript, runs in a Web Worker.
//
// Texture convention (see surface.js): row 0 is v = 0, columns run along +u; upload with flipY = false. Normal maps store
// the slopes along +u and +v (green = +Y = "OpenGL"), so take the tangent frame from the UV gradients; ground UVs are
// mirrored with respect to walls and a fixed-handed frame would light half of the world inside out. ORM holds occlusion,
// roughness and metalness in R, G, B. Albedo is sRGB-encoded; normal and ORM are linear data.
//
// Everything here is MODELLED: typical Indian building materials, not photographs or surveys of Puri.

import { MATERIAL_KEYS } from '../shared/material_keys.js';
import { craftedRecipes } from './recipes_crafted.js';
import { ASPHALT, groundRecipes } from './recipes_ground.js';
import { GRIT, litterRecipes, SOIL } from './recipes_litter.js';
import { masonryRecipes } from './recipes_masonry.js';
import { CARDS, natureRecipes } from './recipes_nature.js';
import { peopleRecipes } from './recipes_people.js';
import { rgb, Surface } from './surface.js';

const RECIPES = { ...masonryRecipes, ...craftedRecipes, ...groundRecipes, ...litterRecipes, ...natureRecipes, ...peopleRecipes };

/**
 * @typedef {object} MaterialDef
 * @property {[number, number]} repeat     metres covered by one texture tile along u and v
 * @property {number} size                 recommended texture size: 1024 for what is seen from a standing person's feet up
 * @property {[number, number]} roughness  range found in the ORM map
 * @property {[number, number]} metalness  range found in the ORM map
 * @property {number} normalScale          factor on normal.xy; 1 reproduces the modelled relief
 * @property {number} alphaTest            0 = opaque; otherwise the coverage threshold (prefer alpha-to-coverage with MSAA)
 * @property {'front' | 'double'} side
 * @property {'paint' | 'shift'} tint      paint: the texture is near neutral and the vertex tint is the colour;
 *                                         shift: the texture has its own colour and the tint (white = as is) only shifts it
 * @property {{strength: number, warm: number}} macro  large-scale brightness and hue variation and stains, see shading.js
 * @property {number} detile               1 = irregular, may be sampled twice with random offsets; 0 = laid pattern, must not
 * @property {number} dust                 0..1 share of road dust that settles on upward and sheltered parts
 * @property {{darken: number, roughness: number}} wet  change when soaked
 * @property {number} base                 0xRRGGBB mean albedo the texture is levelled to
 * @property {number} level                0..1 how strictly
 * @property {Record<string, {u: number, half: number, solid: number}>} [cards]  foliage only: the twigs, see recipes_nature.js
 */

const define = (key, repeat, o = {}) => {
  const shared = MATERIAL_KEYS[key];
  return [key, Object.freeze({
    repeat: Object.freeze(typeof repeat === 'number' ? [repeat, repeat] : repeat),
    size: o.size ?? 512,
    roughness: Object.freeze(o.roughness ?? [0.8, 1]),
    metalness: Object.freeze(o.metalness ?? [0, 0]),
    normalScale: o.normalScale ?? 1,
    alphaTest: o.alphaTest ?? 0,
    side: shared.doubleSided ? 'double' : 'front',
    tint: shared.tintable ? 'paint' : 'shift',
    macro: Object.freeze({ strength: o.macro ?? 0.08, warm: o.warm ?? 0.02 }),
    detile: o.detile ? 1 : 0,
    dust: o.dust ?? 0,
    wet: Object.freeze({ darken: o.wet?.[0] ?? 0.3, roughness: o.wet?.[1] ?? 0.45 }),
    base: o.base ?? shared.color,
    level: o.level ?? 1,
    ...(o.cards ? { cards: o.cards } : {}),
  })];
};

/** @type {Readonly<Record<string, MaterialDef>>} every key of MATERIAL_KEYS except `sign`, whose atlas is made by src/signage, and lines (`cable`) */
export const MATERIALS = Object.freeze(Object.fromEntries([
  // Walls
  define('plaster', 3, { size: 1024, detile: 1, macro: 0.07, warm: 0.03, dust: 0.1, roughness: [0.7, 1], wet: [0.3, 0.55] }),
  // Not detiled: its damp foot has to stay at the foot of the wall.
  define('plaster_stained', 3, { size: 1024, macro: 0.13, warm: 0.04, dust: 0.15, roughness: [0.7, 1], wet: [0.35, 0.55] }),
  define('concrete', 2.4, { detile: 0, macro: 0.1, dust: 0.15, roughness: [0.8, 1], wet: [0.35, 0.5] }),
  define('brick', [1.92, 1.36], { size: 1024, macro: 0.1, warm: 0.03, dust: 0.9, roughness: [0.88, 0.96] }),
  define('laterite', [2.4, 1.6], { size: 1024, macro: 0.12, warm: 0.03, dust: 0.1, roughness: [0.9, 1] }),
  define('tile_wall', 1.2, { macro: 0.04, dust: 0.05, roughness: [0.1, 0.92], wet: [0.05, 0.08] }),
  // Temple masonry
  define('stone_khondalite', [3, 2.4], { size: 1024, macro: 0.16, warm: 0.05, dust: 0.1, roughness: [0.8, 0.95] }),
  define('stone_carved', 1.2, { size: 1024, macro: 0.16, warm: 0.05, dust: 0.1, roughness: [0.85, 0.95] }),
  define('stone_chlorite', 1, { detile: 1, macro: 0.06, dust: 0.06, roughness: [0.25, 0.95], wet: [0.15, 0.15] }),
  define('temple_limewash', [3, 2.4], { size: 1024, macro: 0.16, warm: 0.06, dust: 0.08, roughness: [0.88, 0.96] }),
  // Roofs
  define('roof_terrace', 4, { detile: 1, macro: 0.16, warm: 0.03, dust: 0.2, roughness: [0.82, 0.96] }),
  define('roof_tile', [1.72, 1.6], { macro: 0.14, warm: 0.04, roughness: [0.86, 0.94] }),
  define('roof_thatch', 1.5, { macro: 0.14, warm: 0.03, roughness: [0.88, 0.97] }),
  define('metal_sheet', [1.52, 2.4], { macro: 0.08, dust: 0.15, roughness: [0.4, 0.97], wet: [0.12, 0.2] }),
  // Joinery, metal, cloth
  define('wood', [0.9, 1.8], { macro: 0.1, warm: 0.03, dust: 0.1, roughness: [0.45, 0.9] }),
  define('wood_painted', [0.9, 1.8], { macro: 0.05, dust: 0.1, roughness: [0.4, 0.9], base: 0xe9e8e4 }),
  define('metal_painted', 1, { detile: 1, macro: 0.05, dust: 0.1, roughness: [0.3, 0.95], base: 0xeae9e5 }),
  // The shared colour is how dull steel looks; as a mirror-like reflectance it has to be brighter to look like that.
  define('metal_bare', 1, { detile: 1, macro: 0.06, dust: 0.08, roughness: [0.2, 0.7], metalness: [1, 1], base: 0xb6b9bb }),
  define('metal_gilt', 0.5, { size: 256, detile: 1, macro: 0.06, roughness: [0.2, 0.62], metalness: [1, 1], base: 0xd9b062 }),
  define('shutter', [1.2, 0.96], { macro: 0.06, dust: 0.1, roughness: [0.38, 0.95] }),
  define('glass', 1, { size: 256, detile: 1, macro: 0.05, dust: 0.05, roughness: [0.04, 0.3], wet: [0, 0.05] }),
  define('glass_clear', 1, { macro: 0.03, dust: 0.05, roughness: [0.03, 0.15], wet: [0, 0.05] }),
  define('interior_dark', 2, { size: 256, macro: 0.1, roughness: [0.95, 1] }),
  define('fabric', 0.5, { macro: 0.05, dust: 0.05, roughness: [0.88, 0.96] }),
  // People. Their tiles are small and many: no large-scale variation, no dust, and skin and hair do not get wet.
  define('cotton', 0.128, { macro: 0, roughness: [0.85, 0.95] }),
  define('skin', 0.25, { macro: 0, roughness: [0.42, 0.6], wet: [0, 0.5] }),
  define('hair', 0.12, { macro: 0, roughness: [0.75, 0.92], wet: [0, 0.55], base: 0xdcdcdc }),
  define('goods', 0.8, { macro: 0.05, dust: 0.03, roughness: [0.4, 0.95], base: 0xd8d2c8 }),
  define('plastic', 1, { size: 256, detile: 1, macro: 0.04, dust: 0.1, roughness: [0.38, 0.82], base: 0xe8e6e1 }),
  define('rubber', 0.4, { size: 256, macro: 0.06, dust: 0.2, roughness: [0.78, 0.94], base: 0x2e2e31 }),
  define('car_paint', 1, { size: 256, detile: 1, macro: 0.03, dust: 0.12, roughness: [0.15, 0.45], base: 0xeae8e3 }),
  // Ground
  define('asphalt', 4, { size: 1024, detile: 1, macro: 0.03, warm: 0.01, dust: 0.5, base: ASPHALT, roughness: [0.68, 1], wet: [0.45, 0.3] }),
  define('concrete_road', 4, { size: 1024, base: 0x9a9893, macro: 0.16, warm: 0.02, dust: 0.35, roughness: [0.6, 1], wet: [0.4, 0.35] }),
  define('paver', 1.8, { size: 1024, macro: 0.15, warm: 0.03, dust: 0.3, roughness: [0.78, 0.96], wet: [0.35, 0.4] }),
  define('stone_paving', 3, { size: 1024, base: 0x897c73, macro: 0.12, warm: 0.02, dust: 0.18, roughness: [0.6, 0.97], wet: [0.3, 0.3] }),
  define('kerb', [3, 0.5], { size: 1024, macro: 0.07, dust: 0.2, roughness: [0.72, 0.97] }),
  define('road_paint', 4, { size: 1024, macro: 0.08, dust: 0.3, roughness: [0.55, 1], level: 0, wet: [0.1, 0.35] }),
  // Trodden town soil: greyer and darker than the shared key colour, which is closer to clean sand.
  define('earth', 4, { size: 1024, detile: 1, macro: 0.16, warm: 0.05, dust: 0, base: SOIL, roughness: [0.78, 1], wet: [0.45, 0.6] }),
  define('sand_dry', 3, { size: 1024, detile: 1, macro: 0.07, warm: 0.03, roughness: [0.5, 1], wet: [0.45, 0.5] }),
  define('sand_rippled', 3, { size: 1024, detile: 1, macro: 0.07, warm: 0.03, roughness: [0.5, 1], wet: [0.45, 0.5] }),
  define('sand_wet', 4, { size: 1024, detile: 1, macro: 0.08, warm: 0.02, roughness: [0.2, 0.95], wet: [0.2, 0.15] }),
  // Drier than the shared key colour: in the cool season half of it is straw.
  define('grass', 2, { size: 1024, detile: 1, macro: 0.13, warm: 0.1, base: 0x838753, roughness: [0.7, 1] }),
  define('rail_ballast', 1.6, { size: 1024, detile: 1, macro: 0.12, warm: 0.03, dust: 0.1, roughness: [0.85, 0.95] }),
  // Cards on the ground, see GRIT in recipes_litter.js. Its sand has the colour of `earth`, so that it runs into bare soil.
  define('grit', 2, { size: 1024, alphaTest: 0.45, macro: 0.05, warm: 0.02, roughness: [0.35, 0.98], level: 0, wet: [0.45, 0.6] }),
  // Vegetation and water
  define('bark', [1, 1.5], { macro: 0.1, roughness: [0.9, 0.97] }),
  define('leaf', 2, { size: 1024, alphaTest: 0.45, macro: 0.05, roughness: [0.45, 1], base: 0xc8ccbe, cards: CARDS.leaf }),
  define('frond', 2, { size: 1024, alphaTest: 0.4, macro: 0.05, roughness: [0.45, 1], base: 0xc9cebc, cards: CARDS.frond }),
  define('water_tank', 4, { macro: 0.02, roughness: [0.04, 0.32] }),
  define('water_sea', 8, { macro: 0.05, roughness: [0.05, 0.72] }),
]));

export { CARDS, GRIT };

const cap = (c) => Math.min(0.8, c);

/** The unpacked surface (height in metres, linear colour): for tests and for tools that need the height itself. */
export function buildSurface(key, size = MATERIALS[key]?.size) {
  const def = MATERIALS[key];
  if (!def) throw new Error(`No texture recipe for material "${key}"`);
  const surface = new Surface(size, def.repeat);
  const finish = RECIPES[key](surface);
  if (def.level > 0) surface.level(rgb(def.base).map(cap), def.level);
  return { surface, finish };
}

/**
 * @param {string} key material key
 * @param {number} [size] power of two, default MATERIALS[key].size
 * @returns {{albedo: Uint8ClampedArray, normal: Uint8Array, orm: Uint8Array}} size x size RGBA each, tileable
 */
export function generateTextures(key, size) {
  const { surface, finish } = buildSurface(key, size);
  return surface.finish(finish);
}
