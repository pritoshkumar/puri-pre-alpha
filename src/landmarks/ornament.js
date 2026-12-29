// Architectural pieces shared by the landmark models: stepped roofs, ribbed crowns, battlements, doors and boards.
// Everything is built in local coordinates around the y axis (or along a line) and scaled by its caller.

import { MATERIAL_KEYS } from '../shared/material_keys.js';
import { cross, normalize, sub, translation } from '../shared/mesh_builder.js';
import { dist, FRIEZE, lerp, mix, moulded, range, scaleRing, skin, tapered } from './geom.js';
import { grain, limeWear, soiled } from './wear.js';

/** Colours of painted and limewashed masonry, judged from freely licensed photographs (docs/references/landmarks.md). */
export const PAINT = Object.freeze({
  limewash: 0xf3f8ff, // takes the yellow out of the material, whose mean is a warm white
  cream: 0xefe0b8,
  oldWhite: 0xd8dade,
  redBand: 0xa8483a,
  darkRed: 0x7d3228,
  ochre: 0xd9a34a,
  salmon: 0xe3a088,
  paleBlue: 0xc9d9e0,
  peach: 0xeac6a0,
  doorRed: 0x7a2c20,
  signBrown: 0x5a4030,
});

const channels = (color, fn) => [16, 8, 0].reduce((sum, shift) => sum | (Math.round(255 * Math.max(0, Math.min(1, fn(((color >> shift) & 255) / 255, shift)))) << shift), 0);
/** A colour made darker (factor below 1) in all three channels. */
export const dimmed = (color, factor) => channels(color, (v) => v * factor);

const linear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const encoded = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
/** The tint that makes a material look like `color` on average; a tint can only darken, so light colours end up as light as the material. */
export const tintFor = (material, color) => channels(color, (v, shift) => encoded(linear(v) / linear(((MATERIAL_KEYS[material].color >> shift) & 255) / 255)));

/** Smooth render with many coats of paint, as white as the limewashed stone of the halls. */
export const LIME = Object.freeze({ material: 'plaster', color: tintFor('plaster', 0xe4e3da), old: tintFor('plaster', 0xcac7be) });
/** Limewash of the outer wall and of what stands on and behind it: neutral to bluish on photographs of 2026. This tint takes out all yellow. */
export const WASHED = Object.freeze({ material: 'temple_limewash', color: 0xe0eaff, old: 0xc6d0e2 });

/**
 * Body of revolution with smooth normals and, when wanted, ribs that run from its foot to its top: cushions, domes, pots, shafts.
 * @param {Array<[number, number, number?, number?, boolean?]>} profile [radius at the crest of a rib, y, visibility, dirt, sharp edge
 *   here], bottom to top
 * @param {{segments?: number, ribs?: number, perRib?: number, depth?: number, color?: number, wear?: import('./wear.js').Wear | null,
 *   half?: boolean, creviced?: number, stain?: number, band?: string}} o
 *   ribs, perRib: instead of segments; depth: of the grooves as a share of the radius; half: only the side towards +z;
 *   creviced: how much less light the grooves get; stain: how much darker their colour is (dirt, or a dark ground under gilding);
 *   band: an ornamental band of stone_carved that covers the whole height
 */
export function turned(mb, material, profile, { segments, ribs = 0, perRib = 2, depth = 0.1, color, wear = null, half = false, creviced = 0.45, stain = 0, band } = {}) {
  const n = ribs ? ribs * perRib : segments;
  const steps = half ? Math.round(n / 2) : n;
  const swell = (k) => (ribs ? 1 - depth * (1 - Math.abs(Math.sin((Math.PI * k) / perRib))) : 1); // the grooves are sharp, the ribs round
  const rows = profile.flatMap((r) => (r[4] ? [r, r] : [r]));
  const point = (i, k) => {
    const w = rows[i][0] * swell(k);
    const a = (half ? Math.PI : 0) + (k / n) * Math.PI * 2;
    return [w * Math.cos(a), rows[i][1], -w * Math.sin(a)];
  };
  const g = { positions: [], normals: [], uvs: [], tints: [], indices: [] };
  const widest = Math.max(...rows.map(([r]) => r));
  const rgb = [];
  let along = 0;
  let [scale, low] = [1, 0];
  if (band) {
    scale = (FRIEZE[band][1] - FRIEZE[band][0]) / rows.reduce((sum, [r, y], i) => (i ? sum + Math.hypot(r - rows[i - 1][0], y - rows[i - 1][1]) : 0), 0);
    low = FRIEZE[band][0];
  }
  rows.forEach(([r, y, ao = 1, soil = 0], i) => {
    const rise = i > 0 ? Math.hypot(r - rows[i - 1][0], y - rows[i - 1][1]) : 0;
    along += rise;
    for (let k = 0; k <= steps; k++) {
      const around = sub(point(i, k + 1), point(i, k - 1));
      const up = sub(point(Math.min(i + 1, rows.length - 1), k), point(Math.max(i - 1, 0), k));
      g.positions.push(...point(i, k));
      g.normals.push(...(r > 1e-6 ? normalize(cross(around, up)) : [0, i === 0 ? -1 : 1, 0]));
      g.uvs.push((k / n) * Math.PI * 2 * widest * scale, low + along * scale);
      rgb.length = 0;
      if (wear) soiled(wear, ribs ? Math.floor((k % n) / perRib) : k % n, i, soil, rgb);
      else rgb.push(255, 255, 255);
      const deep = ribs ? (1 - swell(k)) / depth : 0;
      g.tints.push(...(stain ? rgb.map((v) => v * (1 - stain * deep)) : rgb), Math.round(255 * Math.max(0.2, (1 - deep * creviced) * ao)));
      if (rise > 1e-6 && k < steps) {
        const row = steps + 1;
        const q = (i - 1) * row + k;
        if (rows[i - 1][0] > 1e-6) g.indices.push(q, q + 1, q + row);
        if (r > 1e-6) g.indices.push(q + row, q + 1, q + row + 1);
      }
    }
  });
  return mb.emit(material, g, { color });
}

/**
 * Amalaka: the ribbed cushion stone that crowns every Kalinga tower and roof. Between y0 and y1, largest radius r in the lower
 * third, as the photographs of the tower and of the gate roofs show it.
 */
export function amalaka(mb, material, y0, y1, r, lod, { ribs = 28, perRib = 2, color, neck = 0.62, wear = null, half = false, stain = 0.25 } = {}) {
  const row = ([s, t, ao, soil]) => [s * r, y0 + t * (y1 - y0), ao, soil];
  if (lod === 2) return mb.lathe(material, [[neck * 0.7, 0], [0.92, 0.03], [1, 0.22], [0.85, 0.7], [neck, 1]].map(row).map(([a, b]) => [a, b]), 10, { smooth: true, color, aosAlong: [0.45, 0.95, 0.95, 0.95, 0.95] });
  if (lod === 1) return turned(mb, material, [[neck * 0.7, 0, 0.4], [0.88, 0.02, 0.6, 0.5], [0.97, 0.25, 0.95, 0.35], [0.88, 0.62, 1, 0.3], [neck, 1, 0.95, 0.4]].map(row), { segments: r > 3 ? 32 : 16, color, wear });
  const profile = r > 0.6
    ? [[neck * 0.7, 0, 0.35], [0.89, 0.02, 0.55, 0.7], [0.98, 0.12, 0.85, 0.5], [1, 0.27, 1, 0.3], [0.95, 0.5, 1, 0.2], [0.85, 0.74, 1, 0.25], [0.72, 0.92, 0.95, 0.4], [neck, 1, 0.85, 0.6]]
    : [[neck * 0.7, 0, 0.35], [0.97, 0.15, 0.75, 0.5], [0.96, 0.55, 1, 0.3], [neck, 1, 0.85, 0.5]];
  return turned(mb, material, profile.map(row), { ribs, perRib, depth: 0.09, color, wear, half, stain });
}

const POT = [[0.34, 0], [0.56, 0.03], [0.56, 0.08], [0.38, 0.12], [0.82, 0.26], [1, 0.4], [0.86, 0.54], [0.4, 0.64], [0.34, 0.7], [0.62, 0.76], [0.56, 0.8], [0.22, 0.85], [0.1, 0.94], [0, 1]];

/** Kalasha: the pot finial. */
export function kalasha(mb, material, y0, y1, r, lod, color) {
  const pick = lod === 0 ? POT : lod === 1 ? POT.filter((_, i) => [0, 2, 3, 5, 7, 9, 11, 13].includes(i)) : [POT[0], POT[5], POT[8], POT[13]];
  return mb.lathe(material, pick.map(([s, t]) => [s * r, y0 + t * (y1 - y0)]), [18, 10, 6][lod], { smooth: lod < 2, color });
}

/** Run fn in the frame of every edge of an outline: origin in its middle, x to the right for someone outside, z outwards. */
export function onEdges(mb, line, y, closed, fn) {
  const n = line.length;
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const [p, q] = [line[i], line[(i + 1) % n]];
    const len = dist(p, q);
    if (len < 0.05) continue;
    const [tx, tz] = [(q[0] - p[0]) / len, (q[1] - p[1]) / len];
    mb.push([-tx, 0, tz, (p[0] + q[0]) / 2, 0, 1, 0, y, -tz, 0, -tx, (p[1] + q[1]) / 2]);
    fn(len / 2, i);
    mb.pop();
  }
}

/**
 * Small upright stones with a keel-shaped head on the edge of a cornice or of a tier of a roof, and a pointed one on every corner.
 * They lie against the face between y0 and y1 and stand `rise` above it, leaning out by `proud`; their backs run into the slope behind.
 * flat: fronts only.
 */
export function tabs(mb, material, line, { y0, y1, rise, width = 0.26, pitch = 0.85, proud = 0.04, depth = 0.4, closed = true, horns = true, flat = false, color, seed = 0, replaceCentre, tier }) {
  const a = width / 2;
  const h = y1 - y0;
  onEdges(mb, line, y0, closed, (half, i) => {
    const count = Math.max(0, Math.floor((2 * half - 0.5) / pitch + 0.5));
    // Optional local ornament owns the innermost pair of upright stones.
    const replaced = replaceCentre?.(mb, line, i, tier, h, material, color);
    for (let k = 0; k < count; k++) {
      const x = ((k + 0.5) / count) * 2 * half - half;
      if (replaced && Math.abs(x) < pitch) continue;
      const tall = h + rise * (0.86 + 0.28 * grain(seed + i, k));
      const [low, z0] = [h + rise * 0.3, -depth];
      // Flush with the face at the foot, so that no gap opens there for someone who looks up.
      const z = (y) => proud * (1.7 * (y / tall)) - 0.004;
      const [foot, z1, zTip] = [z(0), z(low), z(tall)];
      const ao = 0.75 + 0.25 * grain(seed + 7, i, k);
      if (flat) {
        mb.face(material, [[x - a, h * 0.5, z(h * 0.5)], [x + a, h * 0.5, z(h * 0.5)], [x + a * 0.9, low, z1], [x, tall, zTip], [x - a * 0.9, low, z1]], { color, ao, uvOrigin: [x * 3.1, 0.06] });
        continue;
      }
      mb.face(material, [[x - a, 0, foot], [x + a, 0, foot], [x + a, low, z1], [x, tall, zTip], [x - a, low, z1]], { color, aos: [0.7, 0.7, 1, 1, 1].map((v) => v * ao), uvOrigin: [x * 3.1, 0.06] });
      mb.quad(material, [x + a, 0, foot], [x + a, 0, z0], [x + a, low, z0], [x + a, low, z1], { color, ao: 0.8 });
      mb.quad(material, [x - a, 0, z0], [x - a, 0, foot], [x - a, low, z1], [x - a, low, z0], { color, ao: 0.8 });
      mb.quad(material, [x + a, low, z1], [x + a, low, z0], [x, tall, z0], [x, tall, zTip], { color });
      mb.quad(material, [x, tall, zTip], [x, tall, z0], [x - a, low, z0], [x - a, low, z1], { color });
    }
  });
  if (!horns) return;
  const n = line.length;
  const side = width * 1.05;
  for (let i = closed ? 0 : 1; i < (closed ? n : n - 1); i++) {
    const [before, o, after] = [line[(i + n - 1) % n], line[i], line[(i + 1) % n]];
    const [l1, l2] = [dist(before, o), dist(o, after)];
    if (Math.min(l1, l2) < side * 1.2) continue;
    const [d1, d2] = [[(o[0] - before[0]) / l1, (o[1] - before[1]) / l1], [(after[0] - o[0]) / l2, (after[1] - o[1]) / l2]];
    if (d1[0] * d2[1] - d1[1] * d2[0] < 0.5) continue; // only corners that stick out
    const [A, B] = [[o[0] - d1[0] * side, y1, o[1] - d1[1] * side], [o[0] + d2[0] * side, y1, o[1] + d2[1] * side]];
    const O = [o[0], y1, o[1]];
    const tip = [o[0], y1 + rise * 1.15, o[1]];
    const I = [A[0] + d2[0] * side, y1, A[2] + d2[1] * side];
    for (const [p, q] of [[O, A], [B, O], [A, I], [I, B]]) mb.tri(material, p, q, tip, { color });
  }
}

const FAR_LIME = limeWear('far', { column: Infinity, streak: 0 });

/**
 * Stepped pyramid roof of the pidha order: flat tiers in one or more stacks, with a recessed band between the stacks. Every tier has
 * a shadowed neck, an upright face of squared blocks and a sloping top.
 * @param {{ring: Array<[number, number]>, y: number, height: number, stacks: readonly number[], top?: number, cx?: number, cz?: number,
 *          lod: number, material?: string, color?: number, bandColor?: number, bandMaterial?: string, soffit?: number,
 *          wear?: import('./wear.js').Wear | null, tab?: {pitch: number, width?: number, flat?: boolean} | null,
 *          trim?: number, onLedge?: (ring: Array<[number, number]>, y: number) => void}} o
 *   top: scale of the outline at the top; soffit: scale down to which the eave is closed underneath, i.e. where the wall is;
 *   tab: the small upright stones on the edges; onLedge: called for every ledge between two stacks with its edge and height;
 *   trim: colour of a thin moulding round the recess between two stacks, near and mid
 * @returns {{y: number, ring: Array<[number, number]>}} where the crown stands
 */
export function pidhaRoof(mb, { ring, y, height, stacks, top = 0.3, cx = 0, cz = 0, lod, material = 'temple_limewash', color, bandColor, bandMaterial, soffit = 0.9, wear: given = null, tab = null, trim, onLedge }) {
  const BAND = 1.2;
  const wear = given ?? (lod === 2 ? FAR_LIME : null);
  const tiers = stacks.reduce((a, b) => a + b, 0);
  const u = height / (tiers + BAND * (stacks.length - 1));
  const at = (h) => 1 - (1 - top) * (h / height);
  const reach = Math.max(...ring.map(([x, z]) => Math.hypot(x - cx, z - cz)));
  const tuck = Math.min(0.06, 0.24 / reach); // how far the neck under a tier stands back
  const bare = wear?.ochre > 0; // stone: bleached tops and dark faces; limewash: dirty tops and clean faces
  const [drip, face, slope] = bare ? [0.45, 0.6, 0.05] : [0.5, 0.12, 0.42];
  let h = 0;
  let tier = 0;
  stacks.forEach((count, j) => {
    const levels = j === 0 ? [[soffit, 0, 0.3], [1, 0, 0.45, drip, tier % 8]] : [];
    // From far away two tiers together make one band of light and shade.
    for (let i = 0; lod === 2 && i < count; i += 2) {
      const rise = Math.min(2, count - i) * u;
      levels.push([at(h), h, 0.7, 0.9], [at(h), h + 0.5 * rise, 1, 0.05], [at(h + rise), h + rise, 0.85, 0.5]);
      h += rise;
    }
    for (let i = 0; lod < 2 && i < count; i++) {
      const s = at(h);
      const next = at(h + u);
      if (lod === 0) {
        if (h > 0) levels.push([s - tuck * (i ? 1 : 2), h, 0.3]);
        levels.push([s, h, 0.45, drip, tier % 8], [s, h + 0.52 * u, 1, face], [s, h + 0.52 * u, 1, slope], [next - tuck, h + 0.88 * u, 0.85, slope * 0.7], [next - tuck, h + u, 0.3]);
        if (tab) tabs(mb, material, scaleRing(ring, s, s, cx, cz), { y0: y + h + 0.03 * u, y1: y + h + 0.52 * u, rise: 0.42 * u, depth: (s - next) * reach * 0.6 + 0.1, color, seed: tier * 31, tier, ...tab });
      } else {
        if (h > 0 && i === 0) levels.push([s - tuck * 2.6, h, 0.3]);
        levels.push([s, h, 0.35, drip], [s, h + 0.5 * u, 1, face], [next - tuck, h + 0.9 * u, 0.75, slope], [next - tuck, h + u, 0.3]);
        // Every second one, twice as wide.
        if (tab) tabs(mb, material, scaleRing(ring, s, s, cx, cz), { y0: y + h, y1: y + h + 0.5 * u, rise: 0.42 * u, color, seed: tier * 31, ...tab, pitch: tab.pitch * 2, width: (tab.width ?? 0.26) * 1.8, flat: true });
      }
      h += u;
      tier++;
    }
    skin(mb, material, tapered(ring, levels, { y, cx, cz }), { color, wear });
    if (j < stacks.length - 1) {
      // Recessed; far away it is flush, so that no ledge has to close it, and only dark.
      const s = at(h) - (lod < 2 ? tuck * 2.6 : 0);
      skin(mb, bandMaterial ?? material, tapered(ring, [[s, h, 0.35, 0.4], [lod < 2 ? s : at(h + BAND * u), h + BAND * u, 0.35]], { y, cx, cz }), { color: bandColor ?? color, wear });
      const ledge = at(h) - (lod < 2 ? tuck : 0);
      if (lod < 2) {
        const edge = scaleRing(ring, ledge, ledge, cx, cz);
        mb.cap(material, [edge], y + h, { color, ao: 0.6 });
        onLedge?.(edge, y + h);
        if (trim !== undefined) {
          const recess = scaleRing(ring, s, s, cx, cz);
          skin(mb, 'temple_limewash', moulded(recess, [[0, 0.66, 0.5], [0.09, 0.7, 0.8], [0.09, 0.84, 0.95], [0, 0.88, 0.5]].map(([out, t, ao]) => [out, t * BAND * u, ao]), { y: y + h }), { color: trim });
        }
      }
      h += BAND * u;
    }
  });
  const end = top - (lod < 2 ? tuck : 0);
  const crownRing = scaleRing(ring, end, end, cx, cz);
  mb.cap(material, [crownRing], y + height, { color, ao: 0.8 });
  return { y: y + height, ring: crownRing };
}

/**
 * Crown of a pidha roof around the local y axis: low neck, ribbed cushion, low dome with a painted band, pot. The cushion sits
 * right above the last tier, as on the roofs of the gates of Puri. With `bell`, as on the two halls, a broad bell comes first and
 * the cushion is narrower; the radius is then that of the bell.
 * @param {{y: number, top: number, radius: number, lod: number, material?: string, color?: number, trim?: number, ribs?: number,
 *   wear?: import('./wear.js').Wear | null, bell?: boolean, cushion?: number, wheel?: number, pot?: {material: string, color: number}}} o
 *   trim: colour of the painted bands; cushion: width of the crown stone above a bell as a share of the bell; wheel: height of the
 *   small wheel on the tip, 0 for none; pot: when it is not limewashed
 */
export function pidhaCrown(mb, { y, top, radius: r, lod, material = 'temple_limewash', color, trim = PAINT.redBand, ribs = 40, wear = null, bell = false, cushion = 0.66, wheel = 0, pot: clay }) {
  const h = top - y;
  const at = (t) => y + t * h;
  if (lod === 2) {
    const outline = bell
      ? [[0.86, 0], [1, 0.1], [0.92, 0.2], [cushion * 0.8, 0.39], [cushion, 0.45], [cushion * 0.74, 0.56], [cushion * 0.26, 0.65], [cushion * 0.36, 0.8], [0, 1]]
      : r > 1.8 ? [[0.8, 0], [1, 0.12], [0.94, 0.28], [0.72, 0.44], [0.62, 0.57], [0.26, 0.7], [0.26, 0.84], [0, 1]] : [[0.8, 0], [0.98, 0.16], [0.76, 0.44], [0.28, 0.7], [0, 1]];
    mb.lathe(material, outline.map(([s, t]) => [s * r, at(t)]), r > 1.8 ? 8 : 5, { color, smooth: true });
    return;
  }
  const segments = [r > 1.2 ? 28 : 18, r > 1.2 ? 14 : 9][lod];
  const smooth = { segments, color, wear };
  const red = (rows) => turned(mb, 'temple_limewash', rows.map(([s, t]) => [s * r, at(t), 0.95, 0.15]), { segments, color: trim, wear });
  const row = ([s, t, ao, soil, sharp]) => [s * r, at(t), ao, soil, sharp];
  let foot = 0.05;
  let width = r;
  if (bell) {
    // Bell: a bulging rim, a painted band, a dome, a second band, and the slope up to the crown stone.
    const fluted = (rows, ribs, depth) => turned(mb, material, rows.map(row), { ribs: lod === 0 ? ribs : 0, segments, depth, creviced: 0.3, color, wear });
    const end = cushion * 0.86;
    fluted([[0.8, 0, 0.4, 0.4], [0.95, 0.025, 0.6, 0.5], [1, 0.09, 1, 0.25], [0.99, 0.145, 1, 0.3], [0.93, 0.185, 0.75, 0.55]], 36, 0.025);
    red([[0.94, 0.18], [0.965, 0.19], [0.955, 0.207], [0.91, 0.212]]);
    fluted([[0.91, 0.21, 0.9, 0.4], [0.84, 0.26, 1, 0.2], [0.77, 0.3, 1, 0.2], [0.74, 0.315, 0.7, 0.5]], 24, 0.02);
    red([[0.74, 0.31], [0.76, 0.319], [0.75, 0.334], [0.7, 0.338]]);
    fluted([[0.71, 0.336, 0.9, 0.4], [(0.71 + end) / 2, 0.368, 1, 0.25], [end, 0.4, 0.6, 0.55]], 24, 0.02);
    foot = 0.4;
    width = cushion * r;
  }
  const k = width / r;
  const span = (t) => foot + t * (bell ? 0.9 : 1); // the same crown, squeezed above a bell
  const upper = ([s, t, ...rest]) => row([s * k, span(t), ...rest]);
  if (!bell) turned(mb, material, [[0.84, 0, 0.45], [0.84, 0.06, 0.35]].map(row), smooth);
  const [cushionTop, domeTop] = bell ? [0.17, 0.27] : [0.36, 0.62];
  amalaka(mb, material, at(foot), at(span(cushionTop)), width, lod, { ribs, color, neck: 0.74, wear });
  // Its underside closes the grooves of the cushion for someone who looks up.
  red([[0.62 * k, span(cushionTop - 0.02)], [0.77 * k, span(cushionTop + 0.006)], [0.75 * k, span(cushionTop + 0.028)]]);
  const dome = cushionTop + 0.028;
  const lift = (t) => dome + t * (domeTop - dome);
  turned(mb, material, [[0.74, dome, 0.9, 0.35], [0.7, lift(0.35), 1, 0.15], [0.58, lift(0.65), 1, 0.12], [0.42, lift(0.88), 1, 0.15], [0.26, lift(1), 0.8, 0.4]].map(upper), smooth);
  const pot = at(span(domeTop)) - 0.02 * h;
  const tip = wheel ? top - wheel : top;
  potFinial(mb, { material, color, trim, ...clay, y0: pot, y1: tip, r: width * (bell ? 0.36 : 0.28), lod });
  if (wheel) smallWheel(mb, tip - wheel * 0.08, wheel, lod);
}

/** Pot with a painted ring round its belly on a moulded foot, tapering to a stub. */
export function potFinial(mb, { material, y0, y1, r, lod, color, trim = PAINT.redBand }) {
  const at = ([s, t, ao = 1, soil = 0, sharp]) => [s * r, y0 + t * (y1 - y0), ao, soil, sharp];
  const segments = [r > 0.35 ? 16 : 11, r > 0.35 ? 8 : 6][lod];
  if (lod) {
    turned(mb, material, [[0.8, 0], [0.62, 0.1], [1, 0.36], [0.9, 0.5], [0.46, 0.6], [0.6, 0.7], [0.2, 0.82], [0, 1]].map(at), { segments, color });
    return;
  }
  turned(mb, material, [[0.86, 0, 0.7], [0.86, 0.06, 1, 0, true], [0.6, 0.09, 0.6], [0.6, 0.13, 0.6], [0.86, 0.22], [0.98, 0.33], [1, 0.37]].map(at), { segments, color });
  turned(mb, 'temple_limewash', [[1, 0.37], [1.06, 0.385], [1.06, 0.42], [1, 0.435]].map(at), { segments, color: trim });
  turned(mb, material, [[1, 0.435], [0.84, 0.5], [0.52, 0.55, 0.7], [0.5, 0.6, 0.7], [0.74, 0.64, 0.9, 0, true], [0.74, 0.69, 1, 0, true], [0.46, 0.73, 0.7], [0.32, 0.8], [0.26, 0.94, 1, 0, true], [0, 1]].map(at), { segments, color });
}

/** The small wheel on the tip of a roof, seen from the front and the back: rim, spokes, hub. */
export function smallWheel(mb, y, height, lod, color = 0x4a5442) {
  const [r, cy] = [height * 0.4, y + height * 0.56];
  const n = lod === 0 ? 12 : 6;
  mb.tube('metal_painted', Array.from({ length: n + 1 }, (_, k) => [Math.cos((k / n) * 2 * Math.PI) * r, cy + Math.sin((k / n) * 2 * Math.PI) * r, 0]), height * 0.055, lod === 0 ? 5 : 3, { color });
  mb.tube('metal_painted', [[0, y - height * 0.1, 0], [0, cy + r + height * 0.1, 0]], height * 0.05, 4, { color, caps: true });
  if (lod === 0) for (const a of [0.25, 0.5, 0.75]) mb.tube('metal_painted', [[-Math.cos(a * Math.PI) * r, cy - Math.sin(a * Math.PI) * r, 0], [Math.cos(a * Math.PI) * r, cy + Math.sin(a * Math.PI) * r, 0]], height * 0.035, 4, { color });
}

/**
 * Flat polygon in the plane z that faces +z, or -z when `back` is set.
 * @param {Array<[number, number, number?, number?]>} outline [x, y, visibility?, dirt?], counter-clockwise from the front
 * @param {{color?: number, back?: boolean, wear?: import('./wear.js').Wear | null, strip?: number, uv?: number[], per?: number}} [o]
 *   uv: place in the texture of the point (0, 0); per: metres of texture per metre
 */
export function plate(mb, material, outline, z, { color, back = false, wear = null, strip = 0, uv = [0, 0], per = 1 } = {}) {
  const g = { positions: [], normals: [], uvs: [], tints: [], indices: [] };
  const rgb = [];
  outline.forEach(([x, y, ao = 1, soil = 0], i) => {
    g.positions.push(x, y, z);
    g.normals.push(0, 0, back ? -1 : 1);
    g.uvs.push(uv[0] + per * (back ? -x : x), uv[1] + per * y);
    rgb.length = 0;
    if (wear) soiled(wear, strip, 0, soil, rgb);
    else rgb.push(255, 255, 255);
    g.tints.push(...rgb, Math.round(255 * ao));
    if (i >= 2) g.indices.push(0, ...(back ? [i, i - 1] : [i - 1, i]));
  });
  return mb.emit(material, g, { color });
}

const ROUND = [[1, 0], [1, 0.58], [0.72, 0.87], [0, 1], [-0.72, 0.87], [-1, 0.58], [-1, 0]];
const KEEL = [[1, 0], [0.93, 0.73], [0, 1], [-0.93, 0.73], [-1, 0]]; // a pointed arch, as near as five points come to it

/** The part of a convex head where nx * x + ny * y <= d. Its foot has to stay. */
function cut(head, nx, ny, d) {
  const out = [];
  head.forEach(([x, y], i) => {
    const [px, py] = head[(i + head.length - 1) % head.length];
    const [now, before] = [nx * x + ny * y - d, nx * px + ny * py - d];
    if (now > 0 !== before > 0) out.push([lerp(px, x, before / (before - now)), lerp(py, y, before / (before - now))]);
    if (now <= 0) out.push([x, y]);
  });
  return out;
}

/** One stone in twenty has lost its head at a slant, one in seven a shoulder. n, m: even noise 0..1. */
function battered(head, n, m) {
  const side = m < 0.5 ? 1 : -1;
  if (n < 0.05) return cut(head, 0.3 * side, 1, 0.5 + 0.35 * Math.abs(2 * m - 1));
  if (n < 0.19) return cut(head, 0.9 * side, 1, 1.12 + 0.24 * Math.abs(2 * m - 1));
  return head;
}

/**
 * Battlements: upright stones with rounded heads along a line whose outside is where a ring's outside would be.
 * @param {{y: number, height: number, width?: number, pitch?: number, thickness?: number, inset?: number, lod: number, color?: number,
 *   both?: boolean, uneven?: boolean, old?: number, wear?: import('./wear.js').Wear | null, seed?: number}} o
 *   both: also the side towards the inside; uneven: high stones and low ones by turns, the low ones pointed; old: 0..1, how much size,
 *   form, tilt and dirt differ from stone to stone, and whether some are broken. The same at every level of detail
 */
export function merlons(mb, material, line, { y, height, width = 0.72, pitch = 0.98, thickness = 0.42, inset = 0.06, lod, color, both = true, uneven = false, old = 0, wear = null, seed = 0 }) {
  for (let i = 0; i + 1 < line.length; i++) {
    const [p, q] = [line[i], line[i + 1]];
    const len = dist(p, q);
    const count = Math.floor(len / pitch);
    if (!count) continue;
    const [tx, tz] = [(q[0] - p[0]) / len, (q[1] - p[1]) / len];
    // As on photograph N4: high stones differ in width by up to a quarter, low ones by half as much and are a little narrower on
    // average; the gaps between them are nearly equal.
    const isLow = (k) => uneven && k % 2 === 1;
    const widths = range(count, (k) => width * (isLow(k) ? 0.87 : 1) * (1 + old * (isLow(k) ? 0.14 : 0.27) * (2 * grain(seed, i * 1000 + k) - 1)));
    const sum = widths.reduce((a, b) => a + b);
    const fit = Math.min(1, (len - 0.05 * count) / sum);
    const gap = (len - fit * sum) / count;
    let start = 0;
    for (let k = 0; k < count; k++) {
      const key = i * 1000 + k;
      const noise = (salt) => grain(seed + salt, key);
      const about = (salt) => old * (2 * noise(salt) - 1); // -old..old
      const half = (fit * widths[k]) / 2;
      const [cx, cz] = mix(p, q, (start + gap / 2 + half) / len);
      start += gap + 2 * half;
      const tall = height * (isLow(k) ? 0.86 : 1) * (1 - 0.15 * old * noise(3));
      const head = lod || isLow(k) || old * noise(13) > 0.55 ? KEEL : ROUND;
      // Most stones are fairly clean, a few nearly black; on some the wash has gone from the head down.
      const dirt = lerp(1, 0.3 + 1.5 * noise(17) ** 2, old);
      const bald = old * (noise(23) > 0.82 ? 0.7 : 0);
      const outline = (old ? battered(head, noise(5) / old, noise(7)) : head).map(([a, b]) => [a * half, b * tall, 0.8 + 0.2 * b, Math.min(1, (0.75 - 0.35 * b) * dirt + bald * b)]);
      // Rendered and painted: the runs in the top course of the texture, not its blocks and bare patches.
      const [v, per] = material === 'temple_limewash' ? [2.13, 0.25 / height] : [noise(3) * 2.4, 1];
      const look = { color, wear, strip: key, uv: [noise(0) * 3, v], per };
      // Local axes: x against the direction of the line (left to right for someone outside), z outward. Old stones lean a little.
      mb.push([-tx, 0, tz, cx - tz * inset, 0, 1, 0, y, -tz, 0, -tx, cz + tx * inset]);
      mb.push([1, 0.06 * about(29), 0, 0, 0, 1, 0, 0, 0, 0.05 * about(31), 1, 0]);
      if (lod) {
        // A card that is seen from both sides stands for the block.
        plate(mb, material, outline, -thickness / 2, look);
        if (both) plate(mb, material, outline, -thickness / 2, { ...look, back: true });
      } else {
        plate(mb, material, outline, 0, look);
        if (both) plate(mb, material, outline, -thickness, { ...look, back: true });
        const edge = wear ? dimmed(color ?? 0xffffff, 0.8) : color;
        for (let e = 0; e + 1 < outline.length; e++) {
          const [[ax, ay], [bx, by]] = [outline[e], outline[e + 1]];
          const [u, v0, v1] = [noise(0) * 3, v + per * ay, v + per * by];
          mb.quad(material, [ax, ay, 0], [ax, ay, -thickness], [bx, by, -thickness], [bx, by, 0], { color: edge, uv: [[u, v0], [u + per * thickness, v0], [u + per * thickness, v1], [u, v1]] });
        }
      }
      mb.pop();
      mb.pop();
    }
  }
}

/**
 * Closed double door in a painted frame, front at local z = 0, sill at y = 0, middle at x = 0.
 * @param {{half: number, height: number, lod: number, leaf?: number, frame?: number, trim?: number, studs?: boolean, material?: string}} o
 */
export function closedDoor(mb, { half, height, lod, leaf = PAINT.doorRed, frame = PAINT.cream, trim = PAINT.redBand, material = 'wood_painted' }) {
  const w = 0.32;
  mb.box('plaster', -half - w, 0, 0, -half, height + w, 0.16, { faces: 'xXyz', color: frame });
  mb.box('plaster', half, 0, 0, half + w, height + w, 0.16, { faces: 'xXyz', color: frame });
  mb.box('plaster', -half, height, 0, half, height + w, 0.16, { faces: 'yYz', color: frame });
  mb.box(material, -half, 0, 0, -0.015, height, 0.05, { faces: 'xz', color: leaf, ao: 0.85 });
  mb.box(material, 0.015, 0, 0, half, height, 0.05, { faces: 'Xz', color: leaf, ao: 0.85 });
  mb.box('interior_dark', -0.015, 0, 0, 0.015, height, 0.01, { faces: 'z' });
  if (lod) return;
  for (const x of [-half - w, half + w - 0.07]) mb.box('plaster', x, 0, 0.16, x + 0.07, height + w, 0.2, { faces: 'xXyz', color: trim });
  mb.box('plaster', -half - w, height + w - 0.07, 0.16, half + w, height + w, 0.2, { faces: 'yYz', color: trim });
  const rows = Math.max(3, Math.round(height / 0.75));
  const cell = (half - 0.1) / 2;
  for (const side of [-1, 1]) {
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < 2; c++) {
        const x = side * (0.06 + cell * (c + 0.5));
        const y = ((r + 0.5) * height) / rows;
        const [a, b] = [cell * 0.42, (height / rows) * 0.42];
        mb.box(material, x - a, y - b, 0.05, x + a, y + b, 0.085, { faces: 'xXyYz', color: leaf });
      }
    }
  }
}

/**
 * Board on two posts, front at local z = 0, facing +z, standing on y = 0. Lettering is added by the signage module on the
 * face whose centre, size and direction the notice label carries.
 */
export const BOARD = Object.freeze({ width: 2.0, height: 1.25, foot: 0.85, depth: 0.07 });
/** Greyed wood and a sheet that has hung in the sun and the rain. The lettering brings its own ground: PAPER in src/signage/town_atlas.js. */
const WEATHERED = Object.freeze({ wood: 0x4a4038, paper: 0xb9a888 });
export function board(mb, lod) {
  const { width, height, foot, depth } = BOARD;
  const half = width / 2;
  const wood = { color: WEATHERED.wood };
  if (lod < 2) for (const x of [-half + 0.12, half - 0.12]) mb.box('metal_painted', x - 0.045, 0, -depth - 0.09, x + 0.045, foot + height, -depth, { faces: 'xXyzZ', ...wood });
  mb.box('metal_painted', -half, foot, -depth, half, foot + height, 0, { faces: lod < 2 ? 'xXyYzZ' : 'xXyzZ', ...wood });
  if (lod < 2) mb.quad('plaster', [-half + 0.06, foot + 0.06, 0.004], [half - 0.06, foot + 0.06, 0.004], [half - 0.06, foot + height - 0.06, 0.004], [-half + 0.06, foot + height - 0.06, 0.004], { color: WEATHERED.paper });
}

/**
 * Painted lettering, as large as fits a field of the given size, just in front of local z. Draws nothing without a face.
 * @param {{uv: [number, number, number, number], width: number, height: number} | undefined} face from ctx.faces
 */
export function lettering(mb, face, { half, y0, y1, z }) {
  if (!face) return;
  const k = Math.min((2 * half) / face.width, (y1 - y0) / face.height);
  const [w, h, middle] = [(face.width * k) / 2, (face.height * k) / 2, (y0 + y1) / 2];
  const [u0, v0, u1, v1] = face.uv;
  mb.quad('sign', [-w, middle - h, z + 0.01], [w, middle - h, z + 0.01], [w, middle + h, z + 0.01], [-w, middle + h, z + 0.01], { uv: [[u0, v1], [u1, v1], [u1, v0], [u0, v0]] });
}

/** Run fn with the local axis moved to (x, y, z). */
export const standing = (mb, x, y, z, fn) => mb.within(translation(x, y, z), fn);
