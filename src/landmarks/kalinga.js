// Kalinga temple architecture in parametric form: the curvilinear tower (rekha), the hall with a stepped pyramid roof (pidha),
// the vaulted shrine (khakhara) and the flat-roofed hall. Every builder works in local coordinates: middle of the building at
// x = z = 0, front towards +z, y = 0 at the foot.
//
// Vocabulary, bottom to top: pista (plinth); bada (wall: pabhaga, jangha, bandhana, jangha, baranda); gandi (spire or
// pyramid); mastaka (crown: beki, amalaka, khapuri, kalasha). A face is divided into vertical projections (ratha): raha in the
// middle, anuratha beside it, kanika at the corner. The divisions follow the descriptions cited in docs/references/landmarks.md.

import { scaling } from '../shared/mesh_builder.js';
import { withWinding } from '../shared/polygon.js';
import { roofLion } from './beasts.js';
import { rolls } from './carving.js';
import { lerp, moulded, range, rathaRing, rect, scaleRing, skin, tapered } from './geom.js';
import { amalaka, closedDoor, kalasha, merlons, onEdges, PAINT, pidhaCrown, pidhaRoof, tintFor, turned } from './ornament.js';
import { grain, limeWear, stoneWear } from './wear.js';

/** Projections of a face: [reach along the face, depth behind the middle one], both as shares of the half side. */
const RATHA = Object.freeze({
  pancha: [[0.3, 0], [0.64, 0.062], [1, 0.12]],
  tri: [[0.42, 0], [1, 0.09]],
  plain: [[1, 0.05]],
});
/**
 * The same for the wall of a tower. Its corners are cut back so far that it looks almost equally wide from every side: derived
 * from the great tower, whose outline three photographs show square on, from 20 and from 35 degrees.
 */
const ROUNDED = Object.freeze({
  pancha: [[0.22, 0], [0.51, 0.11], [1, 0.25]],
  // Seven divisions (sapta-ratha), and the five of the great tower parted into eleven: three on the middle, two on each of the others.
  // published: the numbers (the latter from the DAI survey of the outside, p. 65); modelled: widths and depths, never outside `pancha`
  sapta: [[0.18, 0], [0.38, 0.07], [0.59, 0.15], [1, 0.25]],
  eleven: [[0.1, 0], [0.22, 0.022], [0.365, 0.11], [0.51, 0.14], [0.63, 0.25], [1, 0.285]],
  tri: [[0.4, 0], [1, 0.2]],
  plain: [[1, 0.16]],
});
/** And for its spire, where the projections are parted by deep grooves. */
const GROOVED = Object.freeze({
  pancha: [[0.21, 0], [0.27, 0.2], [0.5, 0.12], [0.56, 0.3], [1, 0.24]],
  sapta: [[0.16, 0], [0.205, 0.17], [0.36, 0.07], [0.405, 0.24], [0.57, 0.15], [0.615, 0.31], [1, 0.24]],
  tri: [[0.38, 0], [0.45, 0.24], [1, 0.18]],
});
/** The spire of a large tower seen from near: finer ribs on the middle and the corner projections. */
const RIBBED = Object.freeze({
  pancha: [[0.075, 0.012], [0.1, 0.045], [0.21, 0], [0.27, 0.2], [0.5, 0.12], [0.56, 0.3], [0.64, 0.235], [0.665, 0.27], [1, 0.24]],
  tri: GROOVED.tri,
});
/**
 * Brightness of the edges of an outline with grooves: their floors and flanks get less light than the ribs. Carried in the tint, so
 * that the ribs are still seen where they are too fine for the shadows.
 */
function grooveTones(ring, floor, flank) {
  const n = ring.length;
  const sticksOut = ring.map((p, i) => {
    const [a, b] = [ring[(i + n - 1) % n], ring[(i + 1) % n]];
    return (p[0] - a[0]) * (b[1] - p[1]) - (p[1] - a[1]) * (b[0] - p[0]) > 0;
  });
  return ring.map((_, i) => [floor, flank, 1][Number(sticksOut[i]) + Number(sticksOut[(i + 1) % n])]);
}

/** User-directed rounded main gandi study: documented five-paga rhythm on each
 * face of the star-square plan, articulated in a near-circular radial envelope.
 * This is not a surveyed circular foundation. Peaks 0/22.5/45deg give raha,
 * anuratha and shared kanika; deeply recessed continuous valleys retain pagas.
 */
const MAIN_ROUND_RADII = Object.freeze([[0,1],[5,.995],[8,.958],[11.25,.865],[14,.899],[17,.961],[22.5,.99],[27,.973],[30,.918],[33.75,.855],[37,.925],[40,.978],[45,1.004]]);
export function roundedMainRadius(theta) {
  const a=Math.abs(theta)%(Math.PI/2), deg=Math.min(a,Math.PI/2-a)*180/Math.PI;
  for(let i=1;i<MAIN_ROUND_RADII.length;i++){
    const [p,v]=MAIN_ROUND_RADII[i-1],[q,w]=MAIN_ROUND_RADII[i];
    if(deg<=q+1e-8){const t=Math.min(1,Math.max(0,(deg-p)/(q-p)));return lerp(v,w,t*t*(3-2*t));}
  }
  return 1;
}
export function roundedMainRatha(half,lod) {
  const n=lod===0?128:64;
  return withWinding(range(n,k=>{const a=k*2*Math.PI/n,r=half*roundedMainRadius(a);return [r*Math.sin(a),r*Math.cos(a)];}));
}

const planOf = (halfX, halfZ, steps) => rathaRing(halfX, halfZ, steps.map(([reach, depth]) => [reach, depth * Math.min(halfX, halfZ)]));
/** Outline for the farthest level: what is left of the projections when seen against the sky. */
const farPlan = (halfX, halfZ, plan) => {
  if (plan === 'plain') return rect(halfX * 0.95, halfZ * 0.95);
  const [reach, corner] = [RATHA[plan][0][0], RATHA[plan].at(-1)[1] * Math.min(halfX, halfZ)];
  const quarter = [[reach * halfX, halfZ], [halfX - corner, halfZ - corner], [halfX, reach * halfZ]];
  const turn = (sx, sz) => quarter.map(([x, z]) => [sx * x, sz * z]);
  return withWinding([...turn(1, 1), ...turn(1, -1).reverse(), ...turn(-1, -1), ...turn(-1, 1).reverse()]);
};

/** Weathered khondalite, dark grey with a trace of brown: a seventh as bright as the limewash above it on photographs. */
export const STONE = Object.freeze({ material: 'stone_khondalite', color: tintFor('stone_khondalite', 0x776d68) });
export const REDWALL = Object.freeze({ material: 'temple_limewash', color: 0x8c3b2e });
export const WHITE = Object.freeze({ material: 'temple_limewash', color: PAINT.limewash });

/**
 * Plinth (pista) and wall (bada) on an outline without grooves.
 * rough: the finest level at which this wall is drawn, for walls of which other walls hide the most (1) or everything (2)
 */
function bada(mb, ring, { plinth, y1, lod: wanted, wall, spread = 0.03, rough = 0 }) {
  const lod = Math.max(rough, wanted);
  const h = y1 - plinth;
  const d = h * spread;
  const at = (t) => plinth + t * h;
  if (plinth > 0 && lod < 2) {
    const out = Math.max(0.12, plinth * 0.22);
    const foot = lod === 0
      ? [[out + d, 0, 0.55], [out + d, plinth * 0.3], [out * 0.5 + d, plinth * 0.38, 0.7], [out * 0.5 + d, plinth * 0.72, 0.9], [out + d, plinth * 0.8, 0.8], [out + d, plinth], [0, plinth, 0.6]]
      : [[out + d, 0, 0.55], [out + d, plinth], [0, plinth, 0.6]];
    skin(mb, 'stone_khondalite', moulded(ring, foot), {});
  }
  let profile;
  if (lod === 0) {
    // Five mouldings at the foot, three in the middle, eight or four under the spire.
    profile = [
      ...rolls(at(0), at(0.2), 5, d),
      [0, at(0.2), 0.7, 0.2], [0, at(0.45), 0.9, 0.5],
      ...rolls(at(0.45), at(0.53), 3, d * 0.7),
      [0, at(0.53), 0.7, 0.2], [0, at(0.785), 0.8, 0.6],
      ...rolls(at(0.785), at(0.965), h > 6 ? 8 : 4, d * 0.8),
      [d * 1.5, at(0.985), 0.5, 0.4], [d * 1.5, y1, 1, 0.3],
    ];
  } else if (lod === 1) {
    profile = [[d, at(0), 0.6], [d, at(0.18)], [0, at(0.2), 0.8], [0, at(0.45)], [d * 0.7, at(0.46), 0.8], [d * 0.7, at(0.52)], [0, at(0.53), 0.8], [0, at(0.785)], [d, at(0.8), 0.75], [d * 1.4, y1]];
  } else profile = [[d * 2, 0, 0.6], [d * 2, plinth], [d, y1]];
  const levels = moulded(ring, profile);
  skin(mb, wall.material, levels, { color: wall.color, wear: wall.material === 'stone_khondalite' ? stoneWear('bada', { column: Infinity, ochre: 0.05 }) : null });
  mb.cap(wall.material, [levels.at(-1).ring], y1, { color: wall.color, ao: 0.6 });
}

/**
 * @typedef {object} RekhaOptions heights above the foot, in metres
 * @property {number} half half side over the middle projections
 * @property {number} plinth
 * @property {number} bada top of the wall
 * @property {number} gandi top of the spire
 * @property {number} neck foot of the amalaka
 * @property {number} amalaka top of the amalaka
 * @property {number} lid top of the lid (khapuri)
 * @property {number} pot top of the pot finial
 * @property {number} topShare width of the spire at its top as a share of its foot
 * @property {number} radius of the amalaka
 * @property {number} bhumis storeys marked on the corner projections
 * @property {0 | 1 | 2} lod
 * @property {'pancha' | 'sapta' | 'tri' | 'plain'} [plan] plain only at LOD 2
 * @property {'eleven'} [wallPlan] finer divisions of the wall alone
 * @property {1} [topLod] level at which cushions and crown begin, for a tower nobody gets near to
 * @property {number} [courses] courses in every storey, instead of the usual number
 * @property {{spans: ReadonlyArray<readonly [number, number]>}} [miniatures] small spires on a lesser tower, as shares of its spire
 * @property {{material: string, color?: number}} [stone]
 * @property {{material: string, color?: number}} [crown]
 * @property {boolean} [spires] miniature spires on the anuratha projections
 * @property {boolean} [mainFacadeTrial] only the documented great tower, near and mid
 * @property {boolean} [bare] without a crown, which its owner builds
 * @property {0 | 1 | 2} [rough] see bada()
 * @property {boolean} [mainRoundedTrial] distinct pilot gandi rounded-ratha interpretation; square plinth unchanged
 * @property {(t:number)=>number} [profileWidth] exact main-only calibrated width; other profiles unchanged
 * @property {number} [curve] exponent of the curve; 1 is straight, larger bends in later
 */

/** Heights of a small tower by the usual proportions. modelled */
export function rekhaLevels(half, height) {
  return {
    half,
    plinth: height * 0.05,
    bada: height * 0.34,
    gandi: height * 0.745,
    neck: height * 0.78,
    amalaka: height * 0.86,
    lid: height * 0.89,
    pot: height,
    topShare: 0.62,
    radius: half * 0.62,
    bhumis: height > 12 ? 5 : 4,
  };
}

/** Curvilinear tower. @param {RekhaOptions} o */
export function rekhaDeula(mb, o) {
  const { half, lod, plan = 'pancha', stone = STONE, topShare, bhumis, curve = 1.2 } = o;
  const great = half > 8;
  bada(mb, planOf(half, half, ROUNDED[o.wallPlan ?? plan]), { plinth: o.plinth, y1: o.bada, lod, wall: stone, rough: o.rough });

  // Spire: outlines scaled along the curve, one stack of courses per storey, a ribbed cushion at each corner.
  const rise = o.gandi - o.bada;
  // A power curve that turns in a little more over the last eighth: the rounded shoulder.
  const width = o.profileWidth ?? ((t) => (1 - (1 - topShare) * t ** curve) * (1 - 0.07 * Math.max(0, (t - 0.88) / 0.12) ** 2));
  const grooves = plan === 'plain' ? ROUNDED : great && lod === 0 ? RIBBED : GROOVED;
  const roundMain = Boolean(o.mainRoundedTrial && great && o.spires);
  const ring = roundMain ? roundedMainRatha(half,lod) : planOf(half, half, grooves[plan]);
  const tones = roundMain ? ring.map((p,i)=>{const q=ring[(i+1)%ring.length],r=(Math.hypot(...p)+Math.hypot(...q))/(2*half);return .64+.36*Math.max(0,Math.min(1,(r-.85)/.15));}) : grooveTones(ring, ...[[0.62, 0.8], [0.45, 0.7], [0.42, 0.72]][lod]);
  const cut = Math.min(0.024, 0.11 / half); // depth of the joints between courses, as a share of the half side
  const key = `spire-${half.toFixed(1)}-${o.pot.toFixed(1)}`;
  const wear = stone.material === 'stone_khondalite' ? stoneWear(key, { column: Infinity, patch: 0.24, ochre: 0.04 }) : null;
  const facade = Boolean(o.mainFacadeTrial && great && o.spires && lod < 2);
  // Main deula has ten corner bhumis of six horizontal courses per published description;
  // the mid mesh retains three grouped courses to protect the existing triangle budget.
  const perStorey = o.courses && lod === 0 ? o.courses : lod === 0 ? (great ? (facade ? 6 : 5) : 4) : lod === 1 && great ? (facade ? 3 : 2) : 1;
  const n = bhumis * perStorey;
  const levels = [];
  for (let i = 0; i < n; i++) {
    const [t0, t1] = [i / n, (i + 1) / n];
    const last = i % perStorey === perStorey - 1; // the course level with the cushion stones stands back, and rain leaves its dirt there
    const s = (t) => width(t) - (lod === 0 && last ? cut * 1.2 : 0);
    const lean = Math.min(0.5, (half * (width(t0) - width(t1))) / (rise * (t1 - t0)));
    const dirt = 0.12 + 0.3 * grain(17, i) + (last ? 0.3 : 0);
    const at = (t) => t * rise;
    if (lod === 0) {
      const mid = lerp(t0, t1, 0.5);
      levels.push([s(t0) - cut, at(t0), 0.4, dirt + 0.3, (2 * i) % 8, great ? 1 : 0.5, lean - 0.75], [s(mid), at(mid), 1, dirt, ((2 * i) % 8) + (great ? 1 : 0.5), great ? 1 : 0.5, lean], [s(t1) - cut, at(t1), 0.7, dirt * 0.6, undefined, undefined, Math.min(0.95, lean + 0.7)]);
    } else if (lod === 1) levels.push([s(t0), at(t0), 0.6, dirt + 0.35], [s(lerp(t0, t1, 0.82)), at(lerp(t0, t1, 0.82)), 1, dirt * 0.5], [s(t1) - cut * 2, at(t1), 0.4, 0.9]);
    else if (!great) levels.push([s(t0), at(t0), i % 2 ? 0.7 : 1, 0.3]);
    else levels.push([s(t0), at(t0), 0.5, 0.85], [s(lerp(t0, t1, 0.35)), at(lerp(t0, t1, 0.35)), 1, 0]); // the storeys as dark joints in the tint
  }
  // Rounded shoulders and the terrace under the neck.
  const gap = o.neck - o.gandi;
  const end = width(1);
  levels.push([end, rise, 0.95, 0.3, undefined, undefined, 0.45], [end * 0.94, rise + gap * 0.14, 0.95, 0.4, undefined, undefined, 0.8], [end * 0.8, rise + gap * 0.26, 0.85, 0.6, undefined, undefined, 0.97]);
  const stack = tapered(ring, levels, { y: o.bada });
  if(roundMain){
    // Smooth the grooves only as the upper shoulder enters the established
    // circular neck; all three existing upper height/width stations stay fixed.
    for(const [i,mix,rad] of [[stack.length-2,.4,end*.94*half],[stack.length-1,.88,end*.8*half]]){
      stack[i].ring=stack[i].ring.map(p=>{const len=Math.hypot(...p),r=lerp(len,rad,mix);return p.map(v=>v*r/len);});
    }
  }
  skin(mb, stone.material, stack, { color: stone.color, wear, tone: (edge) => tones[edge] });
  mb.cap(stone.material, [stack.at(-1).ring], stack.at(-1).y, { color: stone.color, ao: 0.5 });

  if (lod < 2) {
    const corner = half * (1 - GROOVED[plan].at(-1)[1]);
    for (let b = 1; b <= bhumis; b++) {
      const t = (b - 0.5 / 7) / bhumis;
      const s = width(t);
      const size = half * 0.12 * s;
      const c = roundMain ? (roundedMainRadius(Math.PI/4)*half*s-size*.88)/Math.SQRT2 : corner * s - size * 0.72;
      const h = (rise / bhumis) * 0.17;
      for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        mb.within([1, 0, 0, sx * c, 0, 1, 0, o.bada + t * rise - h * 0.6, 0, 0, 1, sz * c], () => cushion(mb, stone, size, h * 1.3, o.topLod ?? lod));
      }
    }
  }
  if (o.spires) spires(mb, o, stone, width, rise);
  if (o.miniatures && lod < 2) lesserSpires(mb, o, stone, width, rise);
  if (!o.bare) rekhaCrown(mb, o.topLod === undefined ? o : { ...o, lod: Math.max(lod, o.topLod) });
}

/** Crown of a small tower: neck, ribbed cushion, lid and pot. */
function rekhaCrown(mb, o) {
  const { lod, plan, stone = STONE, crown = WHITE, radius: r } = o;
  const gap = o.neck - o.gandi;
  if (plan === 'plain') {
    const [n, a] = [o.neck, o.amalaka - o.neck];
    mb.lathe(crown.material, [[r * 0.72, o.gandi + gap * 0.24], [r * 0.7, n], [r * 0.96, n + a * 0.3], [r * 0.94, n + a * 0.75], [r * 0.7, o.lid], [r * 0.2, o.lid + (o.pot - o.lid) * 0.3], [0, o.pot]], 6, { smooth: true, color: crown.color });
    return;
  }
  const at = (y0, y1, t) => lerp(y0, y1, t);
  const segments = [24, 14, 10][lod];
  mb.lathe(stone.material, [[r * 0.8, at(o.gandi, o.neck, 0.24)], [r * 0.72, at(o.gandi, o.neck, 0.36)], [r * 0.7, at(o.gandi, o.neck, 0.9)], [r * 0.6, at(o.neck, o.amalaka, 0.05)]], segments, { color: stone.color, ao: 0.6 });
  const wear = limeWear(`crown-${r.toFixed(1)}`);
  amalaka(mb, crown.material, o.neck, o.amalaka, r, lod, { ribs: 20, color: crown.color, neck: 0.66, wear });
  const lid = [[0.54, -0.25], [0.67, 0.05], [0.6, 0.47], [0.44, 0.8], [0.09, 1]].map(([s, t]) => [s * r, at(o.amalaka, o.lid, t), 1, t < 0.1 ? 0.6 : 0.2]);
  turned(mb, crown.material, lod === 2 ? [lid[0], lid[2], lid[4]] : lid, { segments, color: crown.color, wear });
  kalasha(mb, crown.material, o.lid, o.pot, r * 0.26, lod, crown.color);
}

/** Bhumi amla: a flat ribbed cushion that marks a storey on the corner projection. */
function cushion(mb, { material, color }, r, h, lod) {
  mb.within(scaling(lod ? r : 2 * r, h, lod ? r : 2 * r), () => {
    if (lod === 0) amalaka(mb, material, 0, 1, 0.5, 0, { ribs: 12, perRib: 2, color, neck: 0.7 });
    else mb.lathe(material, [[0.6, 0], [1, 0.5], [0.6, 1]], 6, { color, smooth: true });
  });
}

/** Three miniature towers, one above the other, on each anuratha projection. */
function spires(mb, o, stone, width, rise) {
  const { half, lod } = o;
  const [from, to] = [GROOVED.pancha[1][0], GROOVED.pancha[2][0]];
  const depth = GROOVED.pancha[2][1];
  const spans = [[0.015, 0.37], [0.385, 0.68], [0.695, 0.945]];
  for (const [t0, t1] of spans) {
    const [s0, s1] = [width(t0), width(t1)];
    const height = (t1 - t0) * rise;
    const w = ((to - from) / 2) * half * s0 * 0.94;
    const lean = (half * (1 - depth) * (s0 - s1)) / height; // the little tower follows the face of the big one
    if(o.mainRoundedTrial && half>8){
      // Eight intermediate lobes: orient the original architectural miniature
      // to the actual radial projection instead of the old square face. Rear
      // mesh stays embedded; outward nose maintains shallow visible relief.
      const r=roundedMainRadius(Math.PI/8)*half, z=r*s0-w*.75;
      for(let side=0;side<4;side++)for(const m of [-1,1]){
        const a=side*Math.PI/2+m*Math.PI/8,c=Math.cos(a),s=Math.sin(a);
        mb.push([c,0,s,0,0,1,0,o.bada+t0*rise,-s,0,c,0]);
        mb.push([1,0,0,0,0,1,0,0,0,-r*(s0-s1)/height,1,z]);
        miniature(mb,w,height,lod,stone,Boolean(o.mainFacadeTrial&&lod<2));
        mb.pop(); mb.pop();
      }
      continue;
    }
    for (let side = 0; side < 4; side++) {
      const [c, s] = [[1, 0], [0, 1], [-1, 0], [0, -1]][side];
      for (const m of [1, -1]) {
        const x = m * ((from + to) / 2) * half * s0;
        const sway = (m * ((from + to) / 2) * half * (s0 - s1)) / height;
        const z = half * (1 - depth) * s0 - w * 0.75; // hardly proud of the projection it stands on
        mb.push([c, 0, s, 0, 0, 1, 0, o.bada + t0 * rise, -s, 0, c, 0]);
        mb.push([1, -sway, 0, x, 0, 1, 0, 0, 0, -lean, 1, z]);
        miniature(mb, w, height, lod, stone, Boolean(o.mainFacadeTrial && half > 8 && lod < 2));
        mb.pop();
        mb.pop();
      }
    }
  }
}

/** Small spires on the intermediate projections of a lesser tower. They stand clear of a spire that bulges between their two ends. */
function lesserSpires(mb, { half, bada: foot, miniatures }, stone, width, rise) {
  const [from, to] = [GROOVED.pancha[1][0], GROOVED.pancha[2][0]];
  const face = half * (1 - GROOVED.pancha[2][1]);
  for (const [t0, t1] of miniatures.spans) {
    const [s0, s1] = [width(t0), width(t1)];
    const height = (t1 - t0) * rise;
    const w = ((to - from) / 2) * half * s0 * 0.94;
    const bulge = Math.max(...range(9, (i) => width(lerp(t0, t1, i / 8)) - lerp(s0, s1, i / 8)));
    const middle = ((from + to) / 2) * half;
    for (let side = 0; side < 4; side++) {
      const [c, s] = [[1, 0], [0, 1], [-1, 0], [0, -1]][side];
      for (const m of [1, -1]) {
        mb.push([c, 0, s, 0, 0, 1, 0, foot + t0 * rise, -s, 0, c, 0]);
        mb.push([1, (-m * middle * (s0 - s1)) / height, 0, m * middle * s0, 0, 1, 0, 0, 0, (-face * (s0 - s1)) / height, 1, face * (s0 + bulge) - w * 0.5]);
        miniature(mb, w, height, 1, stone);
        mb.pop();
        mb.pop();
      }
    }
  }
}

function miniature(mb, w, h, lod, { material, color }, facade = false) {
  const body = h * 0.8;
  if (lod === 2) return skin(mb, material, tapered([[w, 0], [w, w * 0.85], [-w, w * 0.85], [-w, 0]], [[1, 0, 0.7, 0.5], [0.72, 0.6 * body, 1, 0.1], [0.3, h, 1, 0.1]]), { closed: false, color });
  const stepped = [[w, -w * 0.6], [w, w * 0.75], [w * 0.5, w * 0.75], [w * 0.5, w], [-w * 0.5, w], [-w * 0.5, w * 0.75], [-w, w * 0.75], [-w, -w * 0.6]];
  const plain = [[w, -w * 0.6], [w, w * 0.85], [-w, w * 0.85], [-w, -w * 0.6]];
  // The published anga-sikharas have a central sculpture niche. Only the architectural
  // recess and its flanking vertical mouldings are represented: no unverified sacred
  // sculpture or interpretation of an empty real niche. Original width/crown retained.
  // Each groove is a real inward stone face, not a painted dark rectangle.
  const nicheNear = [[w,-w*.6],[w,w*.75],[w*.62,w*.75],[w*.62,w*.89],
    [w*.48,w*.89],[w*.48,w],[w*.32,w],[w*.32,w*.82],
    [w*.21,w*.82],[w*.21,w*.69],[-w*.21,w*.69],[-w*.21,w*.82],
    [-w*.32,w*.82],[-w*.32,w],[-w*.48,w],[-w*.48,w*.89],
    [-w*.62,w*.89],[-w*.62,w*.75],[-w,w*.75],[-w,-w*.6]];
  const nicheMid = [[w,-w*.6],[w,w*.85],[w*.36,w*.85],[w*.36,w*.68],
    [-w*.36,w*.68],[-w*.36,w*.85],[-w,w*.85],[-w,-w*.6]];
  const s = (t) => 1 - 0.42 * t ** 1.7;
  const wear = stoneWear('miniature', { column: Infinity, patch: 0.15, ochre: 0 });
  const levels = lod === 0
    ? range(7).flatMap((i) => [[s(i / 7) - 0.05, (i / 7) * body, 0.45, 0.6], [s((i + 0.35) / 7), ((i + 0.35) / 7) * body, 1, 0.2], [s((i + 0.8) / 7), ((i + 0.8) / 7) * body, 1, 0.1]]).concat([[0.5, body, 0.6, 0.6]])
    : [[1, 0, 0.6, 0.6], [s(0.15), 0.15 * body, 1, 0.1], [s(0.55), 0.55 * body, 1, 0.1], [0.5, body, 0.7, 0.6]];
  const profile = facade ? (lod === 0 ? nicheNear : nicheMid) : (lod === 0 ? stepped : plain);
  const recessTone = facade ? (edge) => {
    if (lod === 0) return edge === 9 ? .75 : (edge === 8 || edge === 10 ? .86 : 1);
    return edge === 3 ? .78 : (edge === 2 || edge === 4 ? .88 : 1);
  } : undefined;
  skin(mb, material, tapered(profile, levels, { cz: w * 0.1 }), { closed: false, color, wear, tone: recessTone });
  mb.within([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, w * 0.12], () => {
    mb.lathe(material, [[w * 0.4, body - h * 0.01], [w * 0.36, body + h * 0.03]], lod === 0 ? 10 : 6, { color, ao: 0.5 });
    if (lod === 0) amalaka(mb, material, body + h * 0.02, body + h * 0.1, w * 0.68, 0, { ribs: 9, color });
    else mb.lathe(material, [[w * 0.4, body + h * 0.02], [w * 0.68, body + h * 0.05], [w * 0.4, body + h * 0.1]], 6, { color, smooth: true });
    return mb.lathe(material, [[w * 0.45, body + h * 0.1], [w * 0.14, body + h * 0.14], [w * 0.16, body + h * 0.16], [0, h]], lod === 0 ? 8 : 5, { color, smooth: true });
  });
}

/**
 * Hall with a stepped pyramid roof.
 * @param {{halfX: number, halfZ: number, plinth: number, bada: number, roof: number, top: number, stacks: readonly number[], lod: number,
 *   plan?: 'pancha' | 'tri' | 'plain', topShare?: number, radius?: number, wall?: {material: string, color?: number},
 *   cover?: {material: string, color?: number}, rough?: 0 | 1 | 2,
 *   great?: {cushion?: number, wheel?: number, pot?: {material: string, color: number}}}} o
 *   heights above the foot: plinth, top of the wall, top of the pyramid, tip of the finial; rough: see bada();
 *   great: dressed like the two great halls, with a bell under the crown stone, upright stones on every tier, turrets and lions
 */

/**
 * Main hall exterior architectural study, opt-in near/mid only.
 * Historical Puri descriptions distinguish the three halls; dimensions and datum
 * remain the existing approximate envelope. No doors/openings or figure art.
 * The divisions are modeled, not a current measured restoration drawing.
 */
function mainHallBada(mb, ring, { plinth, y1, lod, kind }) {
  const h = y1 - plinth, d = h * .03, at = t => plinth + t * h;
  const near = lod === 0;
  const jag = kind === 'jagamohana', bhoga = kind === 'bhoga';
  const material = 'temple_limewash';
  // Historic ochre on Bhoga, plastered Jagamohana, lower Nata. Current coatings
  // are not surveyed: restrained desaturated warm colors, not bare stone claim.
  const color = jag ? 0x987465 : bhoga ? 0xa77f62 : 0x927568;
  const foot = jag ? Math.max(.12, plinth * .22) + d : 2 * d;
  const cap = jag ? 1.4 * d : d;
  const recess = jag ? -.14 : -.13;
  const wear = limeWear('main-hall-' + kind, { column: near ? 2.65 : 5.5, streak: .45, patchy: true });
  const stone = { material: 'stone_khondalite', color: tintFor('stone_khondalite', bhoga ? 0x987c61 : 0x84756b) };
  const look = { color, wear, scale: near ? 1.45 : 1.25 };
  // The original base/cap extents stay fixed at both junctions.
  const pl = near
    ? [[foot,0,.66,.26],[foot,.10*plinth,.96,.1],[foot*.76,.16*plinth,.72,.35],
      [foot*.76,.26*plinth,.9,.12],[foot*.52,.35*plinth,.7,.28],
      [foot*.52,.67*plinth,.95,.12],[foot*.78,.75*plinth,.65,.38],
      [foot*.92,.87*plinth,.96,.15],[foot*.90,.94*plinth,.72,.32],
      [foot,.985*plinth,.92,.14],[jag?0:foot,plinth,.66,.25]]
    : [[foot,0,.72,.27],[foot,.16*plinth,1,.13],[foot*.62,.25*plinth,.68,.32],
      [foot*.62,.75*plinth,.94,.1],[foot,.9*plinth,.73,.23],[jag?0:foot,plinth,.8,.15]];
  skin(mb, stone.material, moulded(ring, pl), {color:stone.color,wear:stoneWear(kind+'-pedestal',{column:near?2.8:5.5,streak:.45,patch:.12,ochre:.10}),scale:1.4});
  const start = jag ? 0 : foot;
  const p = [[start,plinth,.7,.3]];
  const add = (o,t,a=.9,s=.16) => p.push([o,at(t),a,s]);
  // A few sculpted lower mouldings on Nata, richer pabhaga on the two pidha halls.
  const rollsIn = (lo,hi,n,base,proud) => {
    for(let i=0;i<n;i++){ const a=lo+(hi-lo)*i/n,b=lo+(hi-lo)*(i+1)/n;
      add(base,a,.63,.38); add(proud,a+(b-a)*.42,1,.10); add(base,b-(b-a)*.06,.73,.26); }
  };
  // Jagamohana's old bandhana was plain plastered; retain it as a quiet interval.
  if(jag) {
    rollsIn(.025,.19,near?5:3,0,.72*d);
    add(recess,.22,.86,.18);add(recess,.44,.95,.08);
    add(0,.46,.77,.30);add(0,.54,.94,.10);
    add(recess,.56,.78,.26);add(recess,.76,.95,.09);
    // Ten historically described mouldings, grouped five in mid.
    rollsIn(.785,.96,near?10:5,0,.91*d);
    add(.65*d,.975,.80,.2);
  } else if(bhoga) {
    rollsIn(.02,.19,near?5:3,.08*d,.83*d);
    add(recess,.22,.80,.16);add(recess,.44,.91,.08);
    rollsIn(.46,.54,near?3:2,0,.66*d);
    add(recess,.56,.80,.18);add(recess,.76,.94,.08);
    // Three receding plain shoulders between jangha and the pidha roof.
    add(.83*d,.79,.73,.3);add(.83*d,.83,.9,.1);
    add(.63*d,.845,.75,.28);add(.63*d,.885,.92,.1);
    add(.48*d,.90,.75,.25);add(.48*d,.95,.93,.1);
    add(.72*d,.98,.76,.22);
  } else {
    // Nata: do not transplant figurative Bhoga ornament to this later hall.
    rollsIn(.025,.15,near?3:2,0,.7*d);
    add(0,.19,.82,.16);add(0,.70,.96,.08);
    add(.6*d,.73,.73,.28);add(.6*d,.77,.93,.12);
    add(.2*d,.80,.8,.26);add(.2*d,.94,.97,.08);add(.85*d,.97,.76,.22);
  }
  p.push([cap,y1,.93,.13]);
  const rings=moulded(ring,p);
  skin(mb,material,rings,look);
  mb.cap(material,[rings.at(-1).ring],y1,{color,ao:.6});
  if(!jag&&!bhoga)return;
  // Relief uses the recessed vertical jamb of the wall; its maximum projection
  // does not exceed the prior local plan face. Only long exposed side faces,
  // and non-central exposed offering-hall end panels, are embellished.
  const faceRing=moulded(ring,[[recess,0]])[0].ring;
  onEdges(mb,faceRing,0,true,(half,i)=>{
    const a=faceRing[i],b=faceRing[(i+1)%faceRing.length],dx=b[0]-a[0],dz=b[1]-a[1];
    const lateral=Math.abs(dz)>Math.abs(dx)*5;
    const front=dx<0 && Math.abs(dx)>Math.abs(dz)*5 && (a[1]+b[1])*.5>0;
    if(half<.9||(!lateral&&!(bhoga&&front)))return;
    // The centre of the axial entrance remains visually unaltered and closed.
    if(front&&Math.abs((a[0]+b[0])*.5)<half+.7)return;
    const n=Math.max(1,Math.floor(2*half/(jag?2.3:1.75)));
    const w=Math.min(jag?.42:.34,half/n*.66);
    for(let i=0;i<n;i++){
      const x=(i+.5)*2*half/n-half;
      for(const [t0,t1] of [[.246,.414],[.585,.735]]){
        const y0=at(t0),y2=at(t1),span=y2-y0;
        if(jag) {
          // A shallow rekha-shaped architectural rib, not a figurative niche.
          // Lower/upper fields intentionally retain their plastered background.
          const shape=near?[[w*.90,0],[w*.88,.08],[w*.78,.16],[w*.62,.69],[w*.45,.82],[w*.75,.90],[w*.48,.96],[w*.15,1]]
            :[[w*.9,0],[w*.78,.16],[w*.62,.69],[w*.45,.82],[w*.75,.9],[w*.15,1]];
          const face=shape.map(([a,t])=>[x+a,y0+t*span,.10]).concat([...shape].reverse().map(([a,t])=>[x-a,y0+t*span,.10]));
          mb.face(material,face,{color:0xa18b79,ao:.76});
          for(let k=0;k<shape.length-1;k++){
            const [a,t]=shape[k],[b,u]=shape[k+1];
            for(const s of [-1,1]){
              const f=[ [x+s*a,y0+t*span,.10], [x+s*b,y0+u*span,.10], [x+s*b,y0+u*span,.002], [x+s*a,y0+t*span,.002] ];
              mb.face(material,s>0?f:[...f].reverse(),{color:0x987c6f,ao:.72});
            }
          }
        } else {
          // Historical double barandi niche framing with sixteen-sided supports.
          // Plain shadowed inset: no guessed deity, narrative or actual aperture.
          const g={color:0x796354,ao:.65};
          mb.box(material,x-w,y0,.003,x+w,y0+.10,.105,{faces:'xXyYz',...g});
          mb.box(material,x-w,y2-.10,.003,x+w,y2,.105,{faces:'xXyYz',...g});
          const pil=near?16:8,r=Math.min(.088,w*.29);
          for(const side of [-1,1])mb.within([1,0,0,x+side*(w-r),0,1,0,0,0,0,1,.006],()=>{
            turned(mb,material,[[r,y0+.10,.7],[r,y0+.16,.96],[r*.68,y0+.22,.82],[r*.68,y2-.22,.88],[r,y2-.16,.96],[r,y2-.10,.72]],{segments:pil,half:true,color:0xb09a7d});
          });
          // Shallow nonfigurative stone-toned band; specific floral and
          // scroll carving layout is unknown and remains absent.
          const ledge=[[x-w,y0+.11,.007],[x+w,y0+.11,.007],[x+w,y0+.23,.007],[x-w,y0+.23,.007]];
          // The shadowed plane is omitted rather than adding fake black doors.
          if(near)mb.face(material,ledge,{color:0x857060,ao:.72});
        }
      }
    }
  });
}

// G876. Upper Raha miniature in the Puri exterior view. Local y starts
// .03 courses above the drip. Three courses, depths, returns, symmetry and
// profile are modelled. Only the projecting front and sides are exposed.
function jagamohanaSpire(mb, line, i, tier, h, material, color) {
  if (tier < 10) return false;
  const [x,z] = line[i], [u,v] = line[(i+1)%line.length];
  if (Math.min(Math.abs(x+u), Math.abs(z+v)) > .001) return false;
  if (tier > 10) return true; // already spans the last three of 7 + 6
  const course = h / .49;
  // Rise in courses, half width, front offset, optional fillet below.
  const rows = [
    [.08,.76,.16], [.43,1.07,.55], [.54,1.07,.55,true],
    [1.12,.67,.01], [1.22,.87,.14], [1.44,.87,.14],
    [1.63,.42,-.25], [1.98,.33,-.36], [2.10,.53,-.17],
    [2.23,.53,-.17,true], [2.55,.29,-.44], [2.92,.18,-.58]
  ];
  const rings = rows.map(([t,w,f]) => {
    const y = (t-.03)*course;
    return [[-w,y,-1.94],[-w,y,f],[w,y,f],[w,y,-1.94]];
  });
  mb.face(material,[...rings[0]].reverse(),{color,ao:.62});
  for (let k=1;k<rings.length;k++) {
    const a=rings[k-1], b=rings[k];
    const paint = rows[k][3] ? PAINT.redBand : color;
    for (let j=0;j<3;j++) {
      mb.quad(material,a[j],a[j+1],b[j+1],b[j],{color:paint,ao:j === 1 ? .98 : .83});
    }
  }
  mb.face(material,rings.at(-1),{color});
  return true;
}

export function pidhaDeula(mb, o) {
  const { halfX, halfZ, lod, plan = 'pancha', wall = REDWALL, cover = WHITE, topShare = 0.3, stacks, rough, great } = o;
  if (o.hallFacadeTrial && lod < 2) mainHallBada(mb, planOf(halfX, halfZ, RATHA[plan]), { plinth: o.plinth, y1: o.bada, lod, kind:o.hallFacadeTrial }); else bada(mb, planOf(halfX, halfZ, RATHA[plan]), { plinth: o.plinth, y1: o.bada, lod, wall, rough });
  const eave = Math.min(0.9, halfX * 0.06) + 0.1;
  const ring = lod === 2 ? farPlan(halfX + eave, halfZ + eave, plan) : planOf(halfX + eave, halfZ + eave, RATHA[plan]);
  const soffit = Math.min(halfX / (halfX + eave), halfZ / (halfZ + eave)) - 0.01;
  const key = `pidha-${halfX.toFixed(1)}-${o.top.toFixed(1)}`;
  const wear = cover.material === 'temple_limewash' ? limeWear(key, { column: great && lod === 0 ? 1.5 : Infinity }) : null;
  const dressed = great && lod === 0;
  const { y, ring: last } = pidhaRoof(mb, {
    ring, soffit, y: o.bada, height: o.roof - o.bada, stacks, top: topShare, lod, wear, ...cover,
    trim: o.hallFacadeTrial ? PAINT.redBand : undefined, // the thin reddish lines of the white roofs on photographs of 2013
    tab: great ? { pitch: 0.9, width: 0.36, flat: !o.hallFacadeTrial,
      replaceCentre: dressed && o.hallFacadeTrial === "jagamohana" && stacks.length === 2 && stacks[0] === 7 && stacks[1] === 6 ? jagamohanaSpire : undefined } : null, // nobody gets near enough to see their sides
    onLedge: dressed ? (edge, at) => ledge(mb, edge, at, cover, wear) : undefined,
  });
  const radius = o.radius ?? Math.min(halfX, halfZ) * 0.3;
  pidhaCrown(mb, { y, top: o.top, radius, lod, wear: wear && limeWear(`${key}-crown`), ...cover, ...(great && { bell: true, ribs: 36, ...great }) });
  if (dressed) onEdges(mb, last.length > 12 ? rect(halfX * topShare, halfZ * topShare) : last, y, true, (half) => {
    // Lions at the foot of the bell: one over the middle of every side, one on every corner.
    const k = radius * 0.16;
    for (const [x, turn] of [[0, 0], [half, Math.PI / 4]]) {
      const [s, c] = [Math.sin(turn) * k, Math.cos(turn) * k];
      mb.within([c, 0, s, x - (x ? k * 0.7 : 0), 0, k, 0, 0, -s, 0, c, -k * 0.75], () => roofLion(mb));
    }
  });
}

/** Turrets on the ledge between two stacks of a great roof, and a lion over the middle of every side. */
function ledge(mb, edge, y, cover, wear) {
  onEdges(mb, edge, y, true, (half) => {
    if (half < 0.7) return;
    const n = Math.max(1, Math.round((2 * half) / 2.3));
    for (let i = 0; i < n; i++) {
      const x = ((i + 0.5) / n) * 2 * half - half;
      mb.within([1, 0, 0, x, 0, 1, 0, 0, 0, 0, 1, -0.32], () => turret(mb, cover, wear));
    }
  });
}

/** Small closed turret with a red band and a stepped cap, 1.3 m high. */
function turret(mb, { material, color }, wear) {
  mb.box(material, -0.27, 0, -0.27, 0.27, 0.62, 0.27, { faces: 'xXz', color, ao: 0.85 });
  mb.box('temple_limewash', -0.32, 0.62, -0.32, 0.32, 0.72, 0.32, { faces: 'xXYz', color: PAINT.redBand });
  skin(mb, material, tapered(rect(0.4, 0.4), [[0.76, 0.7, 0.4, 0.5], [1, 0.78, 0.9, 0.3], [0.55, 0.96, 0.8, 0.4], [0.5, 1.04, 0.9, 0.2]]), { color, wear });
  mb.lathe(material, [[0.17, 1.02], [0.2, 1.12], [0, 1.3]], 6, { color, smooth: true });
}

/** Heights of a small pidha hall by the usual proportions. modelled */
export const pidhaLevels = (halfX, halfZ, height) => ({ halfX, halfZ, plinth: height * 0.05, bada: height * 0.42, roof: height * 0.76, top: height });

/** Hall with a flat roof behind battlements. top: tips of the battlements above the foot; lift: of the terrace above the top of the wall, in whose plane it would flicker. */
export function flatHall(mb, { halfX, halfZ, plinth, top, lod, plan = 'tri', wall = REDWALL, rough = 0, lift = 0 }) {
  const crest = Math.min(1.1, (top - plinth) * 0.12);
  const ring = planOf(halfX, halfZ, RATHA[plan]);
  bada(mb, ring, { plinth, y1: top - crest, lod, wall, rough });
  const roof = moulded(ring, [[(top - crest - plinth) * [0.045, 0.042, 0.03][Math.max(lod, rough)], 0]])[0].ring;
  mb.cap('roof_terrace', [roof], lod < 2 ? top - crest + lift : top - crest * 0.3, {}); // far away no parapet that could be seen from behind
  if (lod < 2) merlons(mb, 'temple_limewash', [...roof, roof[0]], { y: top - crest, height: crest, width: crest * 0.72, pitch: crest * 0.8, thickness: 0.3, uneven: true, old: 0.7, lod: 1, color: PAINT.limewash, wear: limeWear('flat') });
  else skin(mb, 'temple_limewash', moulded(roof, [[0, top - crest], [0, top - crest * 0.3]]), { color: PAINT.limewash });
}

/**
 * Hall under a low stepped roof that ends in a flat terrace behind battlements.
 * Heights above the foot: eave, and top of the battlements; topShare: width of the terrace as a share of the eave.
 */
export function terracedHall(mb, { halfX, halfZ, plinth, eave, top, lod, plan = 'tri', wall = REDWALL, cover = WHITE, stacks = [4], topShare = 0.62, rough = 0, hallFacadeTrial = null }) {
  const crest = 0.8;
  if (hallFacadeTrial && lod < 2) mainHallBada(mb, planOf(halfX, halfZ, RATHA[plan]), { plinth, y1:eave,lod,kind:hallFacadeTrial }); else bada(mb, planOf(halfX, halfZ, RATHA[plan]), { plinth, y1: eave, lod, wall, rough });
  const out = Math.min(0.9, halfX * 0.06) + 0.1;
  const outline = planOf(halfX + out, halfZ + out, RATHA[plan]);
  const height = top - crest - eave;
  const look = { lod, ...cover, wear: limeWear('terrace', { column: lod === 0 ? 2 : Infinity }), tab: { pitch: 0.9, width: 0.34, flat: true } };
  const soffit = halfX / (halfX + out) - 0.01;
  let roof;
  if (hallFacadeTrial && lod < 2) {
    // published (Odisha Review 2018, p. 123): seven stepped courses in two tiers, with no recessed band between them and no crown.
    // modelled: four and three, and how far the upper ones stand back. Eave, terrace and all heights are those of the plain roof.
    const [below, above] = [0.83, 0.78]; // leaves a ledge of 0.4 m
    const low = pidhaRoof(mb, { ...look, ring: outline, soffit, y: eave, height: (height * 4) / 7, stacks: [4], top: below });
    roof = pidhaRoof(mb, { ...look, ring: scaleRing(outline, above, above), soffit: 0.97, y: low.y, height: (height * 3) / 7, stacks: [3], top: topShare / above });
  } else roof = pidhaRoof(mb, { ...look, ring: outline, soffit, y: eave, height, stacks, top: topShare });
  const { y, ring } = roof;
  if (lod < 2) merlons(mb, cover.material, [...ring, ring[0]], { y, height: crest, width: crest * 0.72, pitch: crest * 0.8, thickness: 0.3, uneven: true, old: 0.7, lod: 1, color: cover.color, wear: limeWear('terrace-heads') });
  else {
    skin(mb, cover.material, moulded(ring, [[0, y], [0, y + crest * 0.7]]), { color: cover.color });
    mb.cap(cover.material, [ring], y + crest * 0.7, { color: cover.color });
  }
}

/** Shrine with a barrel-vaulted crown (khakhara) lying across its front. */
export function khakharaDeula(mb, { halfX, halfZ, plinth, bada: y1, top, lod, stone = STONE, crown = WHITE }) {
  bada(mb, planOf(halfX, halfZ, RATHA.tri), { plinth, y1, lod, wall: stone });
  const vault = Math.min(halfZ * 0.78, (top - y1) * 0.42);
  const spring = top - vault * 1.35;
  const share = vault / halfZ;
  const ring = planOf(halfX, halfZ, lod === 2 ? RATHA.tri : GROOVED.tri);
  const n = [12, 5, 1][lod];
  const s = (t) => 1 - (1 - share) * t ** 1.4;
  const levels = range(n).flatMap((i) => [[s(i / n) - 0.02, (i / n) * (spring - y1), 0.55], [s((i + 0.4) / n), ((i + 0.4) / n) * (spring - y1), 1]]).concat([[share, spring - y1, 0.7], [share * 0.5, spring - y1 + 0.02, 0.6]]);
  skin(mb, stone.material, tapered(ring, levels, { y: y1 }), { color: stone.color });
  // The vault: half a cylinder along x, closed at both ends.
  const segments = [16, 8, 5][lod];
  const arc = range(segments + 1, (k) => (Math.PI * k) / segments).map((a) => [Math.cos(a) * vault, spring + Math.sin(a) * vault * 1.1]);
  const long = halfX * share + vault * 0.35;
  for (let k = 0; k < segments; k++) {
    const [[z0, h0], [z1, h1]] = [arc[k], arc[k + 1]];
    mb.quad(crown.material, [-long, h0, z0], [long, h0, z0], [long, h1, z1], [-long, h1, z1], { color: crown.color });
  }
  mb.face(crown.material, arc.map(([z, y]) => [long, y, z]).reverse(), { color: crown.color, ao: 0.9 });
  mb.face(crown.material, arc.map(([z, y]) => [-long, y, z]), { color: crown.color, ao: 0.9 });
  for (const x of lod < 2 ? [-long * 0.6, 0, long * 0.6] : [0]) mb.within([1, 0, 0, x, 0, 1, 0, 0, 0, 0, 1, 0], () => kalasha(mb, crown.material, spring + vault * 1.08, top, vault * 0.18, Math.max(lod, 1), crown.color));
}

/**
 * @typedef {object} TemplePart one building of a temple, from the sanctum to the front
 * @property {'rekha' | 'pidha' | 'flat' | 'khakhara'} form
 * @property {number} across width
 * @property {number} along depth on the axis
 * @property {number} height above the foot
 * @property {readonly number[]} [stacks] tiers of a pidha roof
 * @property {object} [look] more options for a tower (RekhaOptions) or a flat hall
 * @property {0 | 1 | 2} [lod] when this part is drawn finer than the others
 */

/**
 * A temple of the usual kind: buildings on one axis, sanctum at the back, entrance at local +z, closed. The row is centred on
 * the origin. Returns the blocks it stands on, for colliders.
 * @param {{row: TemplePart[], lod: 0 | 1 | 2, door?: boolean, plain?: boolean, rough?: 0 | 1 | 2, stone?: object, wall?: object, cover?: object}} o
 *   plain: square outlines without projections, for small temples seen from afar; rough: see bada()
 * @returns {Array<{x: number, z: number, halfX: number, halfZ: number, height: number, form: string}>}
 */
export function kalingaTemple(mb, { row, lod: usual, door = true, plain = false, rough = 0, stone, wall, cover }) {
  const length = row.reduce((sum, p) => sum + p.along, 0);
  let z = -length / 2;
  const blocks = [];
  for (const part of row) {
    const [halfX, halfZ] = [part.across / 2, part.along / 2];
    const cz = z + halfZ;
    const lod = part.lod ?? usual;
    mb.within([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, cz], () => {
      if (part.form === 'rekha') rekhaDeula(mb, { ...rekhaLevels(Math.min(halfX, halfZ), part.height), plan: plain ? 'plain' : halfX > 5 ? 'pancha' : 'tri', lod, rough, ...(stone && { stone }), ...(cover && { crown: cover }), ...part.look });
      else if (part.form === 'pidha') pidhaDeula(mb, { ...pidhaLevels(halfX, halfZ, part.height), stacks: part.stacks ?? [4, 3], plan: plain ? 'plain' : halfX > 5 ? 'pancha' : 'tri', lod, rough, ...(wall && { wall }), ...(cover && { cover }) });
      else if (part.form === 'khakhara') khakharaDeula(mb, { halfX, halfZ, plinth: part.height * 0.05, bada: part.height * 0.5, top: part.height, lod, ...(stone && { stone }), ...(cover && { crown: cover }) });
      else flatHall(mb, { halfX, halfZ, plinth: part.height * 0.08, top: part.height, lod, rough, plan: plain ? 'plain' : 'tri', ...(wall && { wall }), ...part.look });
    });
    blocks.push({ x: 0, z: cz, halfX: halfX + 0.25, halfZ: halfZ + 0.25, height: part.height, form: part.form });
    z += part.along;
  }
  if (door && usual < 2) {
    const front = row.at(-1);
    const height = Math.min(2.6, front.height * 0.22);
    mb.within([1, 0, 0, 0, 0, 1, 0, front.height * 0.05, 0, 0, 1, length / 2 + 0.16], () => closedDoor(mb, { half: Math.min(0.9, front.across * 0.12), height, lod: usual }));
  }
  return blocks;
}
