// Tanks, ponds and the lagoon behind the eastern beach. The data says where still water is, not what kind of water it is: OSM
// calls the lagoon no more than `natural=water`. So it goes by the landmarks. The bathing tanks of the temples stand there with
// a name (`kind: 'tank'`) and get stone steps; every other water has a natural bank of soil, or of sand where it meets the
// beach. That is INFERRED; levels, steps, slopes and stains are all MODELLED.
//
// The collision world stops people at the mapped outline ('surface:water'): the outer face of the coping, or the upper edge
// of the bank. Everything here lies inside it, and goes down to below the water, because still water mirrors it.

import { FLAGS } from '../materials/recipes_ground.js';
import { pointInPolygon } from '../shared/polygon.js';
import { drift, hash, soilTone, TAG } from './partition.js';
import { planar } from './sheets.js';
import { reeds } from './weeds.js';

const PLAIN = Object.freeze({ r: 1, g: 1, b: 1 });

const isBank = (o, i) => o.tag(i) === TAG.WATER || o.tag(i) === TAG.WALL || o.beyond[i]?.mat === 'water_sea';

/** Does a piece of water belong to one of the tanks of the town? @param {Array<{kind: string, rings?: number[][][]}>} landmarks */
export function isTank(outlines, landmarks) {
  const tanks = landmarks.filter(({ kind, rings }) => kind === 'tank' && rings);
  if (tanks.length === 0) return false;
  // A point just inside the longest edge.
  let [x, z, longest] = [0, 0, 0];
  for (const o of outlines) {
    for (let i = 0; i < o.count; i++) {
      if (o.len[i] <= longest) continue;
      longest = o.len[i];
      [x, z] = [(o.x(i) + o.x(i + 1)) / 2 - o.uz[i] * 0.1, (o.z(i) + o.z(i + 1)) / 2 + o.ux[i] * 0.1];
    }
  }
  return tanks.some(({ rings }) => pointInPolygon(x, z, rings.slice(0, 1)));
}

/**
 * @param {import('./dressing.js').Env} env
 * @param {import('./partition.js').Ground} ground
 * @param {import('./outline.js').Outline[]} outlines
 * @param {boolean} tank with steps
 */
export function buildWater(env, ground, outlines, tank) {
  const { sheets } = env;
  const { relief } = sheets;
  // Only the verified clean OSM pool pilot. The 9 cm waterline is modelled appearance, not a stated depth or walkable water level.
  if (ground.surface.pool === true && ["way/1364539665","way/1364539648","way/1364539652"].includes(ground.surface.sourceArea)) {
    const y = relief.at(outlines[0].x(0), outlines[0].z(0)) - 0.09;
    sheets.level("water_tank", ground.loops, y, planar(), PLAIN);
    for (const o of outlines) for (let i = 0; i < o.count; i++) {
      if (!isBank(o, i)) throw new Error("Unexpected non-bank edge in verified pool pilot");
      const x = o.x(i), z = o.z(i), u = o.x(i + 1), v = o.z(i + 1);
      const a = relief.at(x, z), b = relief.at(u, v);
      if (Math.abs(a - y - 0.09) > 0.002 || Math.abs(b - y - 0.09) > 0.002) throw new Error("Pool pilot requires original flat model datum");
      sheets.quad("concrete_road", [x,a,z], [x,y,z], [u,y,v], [u,b,v], [-o.uz[i],0,o.ux[i]], [0,0.09,0,0,o.len[i],0,o.len[i],0.09], [0.8,0.8,0.8], [1,0.85,0.85,1]);
    }
    return;
  }
  if (Number.isFinite(ground.surface.level)) sheets.level('water_tank', ground.loops, ground.surface.level, planar(), PLAIN);
  else if (tank) sheets.region('water_tank', ground.loops, -TANK, planar(), PLAIN);
  else sheets.region('water_tank', ground.loops, 0, planar(), { ...PLAIN, rise: (x, z) => -pondAt(relief, x, z) });
  for (const o of outlines) (tank ? steps : bank)(env, o, outlines);
}

/**
 * The way inwards at both ends of every edge with a bank, per metre, and how much of a bank `reach` metres wide fits before its
 * inner line vanishes. Where a body of water is cut in two, both halves run along the cut, so that their banks meet.
 * @param {(i: number) => number} reach
 */
function waysIn(o, reach) {
  const before = (i) => (i + o.count - 1) % o.count;
  const after = (i) => (i + 1) % o.count;
  const edges = Array.from({ length: o.count }, (_, i) => {
    if (!isBank(o, i)) return null;
    const [p, q] = [before(i), after(i)];
    const from = isBank(o, p) ? o.corner(p, 1, 1, 1, [0, 0]) : [-o.ux[p], -o.uz[p]];
    const to = isBank(o, q) ? o.corner(i, 1, 1, 0, [0, 0]) : [o.ux[q], o.uz[q]];
    const shrink = (from[0] - to[0]) * o.ux[i] + (from[1] - to[1]) * o.uz[i];
    return { from, to, room: shrink > 0 ? Math.min(1, Math.max(0, o.len[i] - 0.02) / (reach(i) * shrink)) : 1 };
  });
  return edges.map((e, i) => {
    if (!e) return null;
    const [r0, r1] = [edges[before(i)], edges[after(i)]].map((other) => (other ? Math.min(e.room, other.room) : 1));
    return { from: e.from.map((v) => v * r0), to: e.to.map((v) => v * r1) };
  });
}

/** Points along edge i about every `step` metres: place, way inwards, distance from its start. */
function stations(o, i, { from, to }, step) {
  const parts = Math.max(1, Math.round(o.len[i] / step));
  return Array.from({ length: parts + 1 }, (_, k) => {
    const t = k / parts;
    const s = o.len[i] * t;
    return { x: o.x(i) + o.ux[i] * s, z: o.z(i) + o.uz[i] * s, dx: from[0] + (to[0] - from[0]) * t, dz: from[1] + (to[1] - from[1]) * t, s };
  });
}

/** Height of the ground beside edge i above the terrain. */
const beside = (o, i) => o.beyond[i]?.lift ?? 0;

// --- the steps of a tank -----------------------------------------------------------------------------------------------------

const TANK = 0.8; // m: how far its water lies below the ground; not the height of any tread below
const COPING = 0.12; // m above the ground
const [TREAD, RISER, TREADS] = [0.36, 0.28, 4];
const BOTTOM = 1.7; // m below the ground

/** Cross section from the outline inwards: [distance inwards, height, ambient visibility at the lower end]. */
const STEPS = [[0, -0.04, 1], [0, COPING, 1], [0.25, COPING, 1]];
for (let k = 1; k <= TREADS; k++) {
  const [w, y] = [0.25 + TREAD * (k - 1), COPING - RISER * k];
  STEPS.push([w, y, 0.72], [w + TREAD, y, 0.92]);
}
STEPS.push([STEPS.at(-1)[0], -BOTTOM, 0.6]);

/** Where the courses of the paving texture begin, and the last one ends: every face of a step shows one course. */
const COURSES = FLAGS.reduce((all, h) => [...all, all.at(-1) + h], [0]);

/** Stone that has been walked on, washed on and rained on for centuries: grey, and darkest where the water comes and goes. */
const DRY = [0.82, 0.88, 0.9];
const SOAKED = [0.44, 0.47, 0.46];
const SLIMY = [0.4, 0.46, 0.27];
const TIDE = [0.2, 0.4]; // m above the water: the dark line, not level, because people carry water up
const SLIME = 0.07; // m above the water

/** How high above the water the stone is wet at a place. */
const tideAt = (x, z) => TIDE[0] + (TIDE[1] - TIDE[0]) * drift(x, z, 3.7, 161);

function stoneAt(x, z, y) {
  const above = y + TANK;
  const base = above < SLIME ? SLIMY : above < tideAt(x, z) ? SOAKED : DRY;
  const k = 0.88 + 0.24 * drift(x, z, 4.6, 162) - 0.24 * drift(x, z, 1.7, 163);
  return base.map((v) => v * k);
}

/** Steps all around, behind a low coping. The risers are cut along the wet line, which would be blurred otherwise. */
function steps({ sheets, lod }, o) {
  const { relief } = sheets;
  const width = STEPS.at(-1)[0];
  waysIn(o, () => width).forEach((way, i) => {
    if (!way) return;
    const places = stations(o, i, way, [3.2, 9, 60][lod]);
    const rim = beside(o, i);
    const u0 = hash(Math.round(o.x(i) * 4), Math.round(o.z(i) * 4), 164) * 3;
    const across = [-o.uz[i], 0, o.ux[i]];
    for (let k = 0; k + 1 < places.length; k++) {
      const [p, q] = [places[k], places[k + 1]];
      const at = ({ x, z, dx, dz }, w, y) => [x + dx * w, relief.at(x + dx * w, z + dz * w) + rim + y, z + dz * w];
      /** A face from [w0, y0] to [w1, y1], heights at p and q. */
      const face = (j, n, w0, w1, [y0p, y0q], [y1p, y1q], f0, f1, ao) => {
        const row = (j * 3) % FLAGS.length;
        const [v0, v1] = [f0, f1].map((f) => COURSES[row] + 0.004 + (FLAGS[row] - 0.008) * f);
        const [s0, s1] = [u0 + 1.7 * j + p.s, u0 + 1.7 * j + q.s];
        const corners = [at(p, w1, y1p), at(q, w1, y1q), at(q, w0, y0q), at(p, w0, y0p)];
        // A riser is wet or dry as a whole: ask a little inside its upper and lower edge.
        const inside = y0p === y1p ? 0 : 0.012 * Math.sign(y0p - y1p);
        const color = [y1p + inside, y1q + inside, y0q - inside, y0p - inside].map((y, c) => stoneAt(corners[c][0], corners[c][2], y));
        sheets.quad('stone_paving', ...corners, n, [s0, v1, s1, v1, s1, v0, s0, v0], color, [ao, ao, 1, 1]);
      };
      for (let j = 1; j < STEPS.length; j++) {
        const [[w0, y0], [w1, y1, ao]] = [STEPS[j - 1], STEPS[j]];
        if (y0 === y1) {
          face(j, UP, w0, w1, [y0, y0], [y1, y1], 0, 1, ao);
          continue;
        }
        const n = y1 > y0 ? across.map((v) => -v) : across; // only the outer face of the coping looks away from the water
        const lines = lod < 2 && y1 < y0 ? [p, q].map(({ x, z, dx, dz }) => tideAt(x + dx * w0, z + dz * w0) - TANK) : [y0, y0];
        if (lines.every((y) => y < y0 - 0.03 && y > y1 + 0.03)) {
          const f = (y0 - (lines[0] + lines[1]) / 2) / (y0 - y1);
          face(j, n, w0, w1, [y0, y0], lines, 0, f, 1);
          face(j, n, w0, w1, lines, [y1, y1], f, 1, ao);
        } else face(j, n, w0, w1, [y0, y0], [y1, y1], 0, 1, ao);
      }
    }
  });
}

const UP = [0, 1, 0];

// --- natural banks -----------------------------------------------------------------------------------------------------------

const POND = 0.55; // m: how far the water lies below the ground
const FILM = 0.12; // m: the same where the ground falls to the sea and the lagoon runs out over it...
const FALL = [0.15, 1.6]; // m ...from and to so far below the level of the town
const WIDE = [1.3, 3.8]; // m from the outline to the water's edge
const SHARE = 0.34; // ...but not more than this share of the way to the other bank
/** [share of the width, height as a share of the depth]: a rim worn round, a slope, and the shallows. */
const PROFILE = [[0, 0], [0.32, -0.1], [0.68, -0.5], [1, -1.05], [1.45, -1.75]];
const FAR = [[0, 0], [0.68, -0.5], [1.45, -1.75]];
const REACH = PROFILE.at(-1)[0];

/** Depth of the water below the ground at a place. */
function pondAt(relief, x, z) {
  const t = Math.min(1, Math.max(0, (-relief.at(x, z) - FALL[0]) / (FALL[1] - FALL[0])));
  return POND + (FILM - POND) * t * t * (3 - 2 * t);
}

/** How far the slope reaches at a place, before the other bank is considered. */
const widthAt = (x, z) => WIDE[0] + (WIDE[1] - WIDE[0]) * Math.min(1, Math.max(0, 0.75 * drift(x, z, 17, 165) + 0.5 * drift(x, z, 5.5, 166) - 0.12));

/** Distance along (nx, nz) from (x, z) to the nearest bank opposite. */
function opposite(outlines, x, z, nx, nz) {
  let least = Infinity;
  for (const o of outlines) {
    for (let i = 0; i < o.count; i++) {
      const det = o.ux[i] * nz - o.uz[i] * nx;
      if (Math.abs(det) < 1e-6 || !isBank(o, i)) continue;
      const [px, pz] = [o.x(i) - x, o.z(i) - z];
      const d = (o.ux[i] * pz - o.uz[i] * px) / det;
      const s = (nx * pz - nz * px) / det;
      if (d > 0.05 && d < least && s > -1e-6 && s < o.len[i] + 1e-6) least = d;
    }
  }
  return least;
}

/** A gentle slope down to the water, damp and dark at its edge, with reeds here and there. */
function bank({ sheets, lod, later }, o, outlines) {
  const { relief } = sheets;
  const profile = lod === 0 ? PROFILE : FAR;
  const last = profile.length - 1;
  const steep = (j) => (profile[j][1] - profile[j - 1][1]) / (profile[j][0] - profile[j - 1][0]);
  const slopes = profile.map((_, j) => (j === 0 ? steep(1) / 2 : j === last ? steep(last) : (steep(j) + steep(j + 1)) / 2));
  const plants = [];
  waysIn(o, (i) => REACH * Math.max(widthAt(o.x(i), o.z(i)), widthAt(o.x(i + 1), o.z(i + 1)))).forEach((way, i) => {
    if (!way) return;
    const them = o.beyond[i];
    const sand = them?.kind === 'beach' || them?.mat === 'water_sea';
    const [before, after] = [(i + o.count - 1) % o.count, (i + 1) % o.count];
    const places = stations(o, i, way, [2.2, 7, 30][lod]);
    const rows = places.map(({ x, z, dx, dz }, k) => {
      // At a cut the other half has to come to the same result: both know how long the cut is.
      const cut = k === 0 && !isBank(o, before) ? o.len[before] : k === places.length - 1 && !isBank(o, after) ? o.len[after] : 0;
      const wide = Math.min(widthAt(x, z), SHARE * (cut || opposite(outlines, x, z, -o.uz[i], o.ux[i])));
      const deep = pondAt(relief, x, z);
      const l = Math.hypot(dx, dz) || 1;
      return profile.map(([f, h], j) => {
        const [px, pz] = [x + dx * wide * f, z + dz * wide * f];
        const damp = Math.min(1, Math.max(0, (-h - 0.2) / 0.6));
        const drowned = Math.min(1, Math.max(0, (-h - 1) / 0.5));
        const k0 = (sand ? 0.97 : 0.88) * (1 - 0.4 * damp) * (1 - 0.3 * drowned);
        const tone = [1, 1, 1];
        if (!sand) soilTone(px, pz, tone);
        const fall = (slopes[j] * deep) / Math.max(0.1, wide);
        return {
          p: [px, relief.at(px, pz) + beside(o, i) * Math.max(0, 1 - f) + h * deep, pz], n: [-(dx / l) * fall, 1, -(dz / l) * fall], uv: [px, pz],
          color: [tone[0] * k0, tone[1] * k0 * (1 - 0.02 * damp), tone[2] * k0 * (1 - 0.06 * damp)], ao: 1 - 0.12 * drowned,
        };
      });
    });
    for (let k = 0; k + 1 < rows.length; k++) {
      for (let j = 0; j < last; j++) {
        const four = [rows[k][j + 1], rows[k + 1][j + 1], rows[k + 1][j], rows[k][j]];
        sheets.quad(sand ? 'sand_dry' : 'earth', ...four.map(({ p }) => p), four.map(({ n }) => n), four.flatMap(({ uv }) => uv), four.map(({ color }) => color), four.map(({ ao }) => ao));
      }
    }
    if (lod > 0 || sand) return;
    for (let k = 0; k + 1 < rows.length; k++) for (let n = 0; n < 4; n++) plants.push({ a: [rows[k][2].p, rows[k][3].p], b: [rows[k + 1][2].p, rows[k + 1][3].p], n });
  });
  if (plants.length) reeds({ sheets, later }, plants);
}
