// The planted strip at the foot of the temple wall, south of the Lion Gate: a low stone wall with a balustrade, a clipped hedge behind it,
// darker shrubs in front of the masonry, and a grey cabinet. Nobody can step into it.
//
// Seen on two photographs from Wikimedia Commons, both by Amitbalani, 25 September 2026, CC0: "Jagannath Temple - Left view.jpg" and
// "Jagannath Temple - Right View.jpg". They show it from beside the southern building to about 35 m from the middle of the gate; there the
// model lets it end. Its ends and the planting behind the hedge are modelled.

import { Rng } from '../shared/rng.js';
import { forecourtBed } from './court_plan.js';
import { moulded, range, rect, skin } from './geom.js';
import { onEdges, tintFor } from './ornament.js';
import { clippedTwigs, leafy, shrub } from './plants.js';
import { stoneWear } from './wear.js';

const STONE = 'stone_khondalite';
const WALL = tintFor(STONE, 0x75594b); // red-brown and ochre
const COPING = tintFor(STONE, 0x94806f);
/** Heights above the forecourt, +/- 0.1 m. */
const HEIGHT = Object.freeze({ soil: 0.5, wall: 0.72, rail: 1.08, hedge: 1.72, cabinet: 1.9 });
const THICK = 0.3;
const HEDGE = Object.freeze({ z: 3.95, half: 0.42 });

/** @param {import('./work.js').Work} work @param {ReturnType<import('./court_plan.js').courtPlan>} plan @param {number} road level of the forecourt */
export function buildForecourtBed(work, plan, road) {
  const { lod, mb } = work;
  const { frame, from: a, to: b, depth: d, cabinet } = forecourtBed(plan);
  const rng = new Rng('forecourt-bed');
  mb.within(frame.matrix(road), () => {
    const line = [[b, 0], [b, d], [a, d], [a, 0]];
    const open = { closed: false };
    const wear = stoneWear('forecourt-bed', { column: [1.6, 5, Infinity][lod], ochre: 0.2 });
    const wall = lod === 0 ? [[0.05, 0, 0.5, 0.9], [0.05, 0.12, 0.9, 0.6], [0, 0.15, 0.8, 0.4], [0, HEIGHT.wall - 0.08, 1, 0.1]] : [[0, 0, 0.6, 0.5], [0, HEIGHT.wall - 0.08, 1, 0.1]];
    skin(mb, STONE, moulded(line, wall, open), { ...open, color: WALL, scale: 0.6, wear });
    skin(mb, STONE, moulded(line, lod === 2 ? [[0, HEIGHT.wall - 0.08], [0, HEIGHT.rail]] : [[0.04, HEIGHT.wall - 0.08, 0.6], [0.04, HEIGHT.wall], [-THICK, HEIGHT.wall]], open), { ...open, color: COPING });
    if (lod < 2) balustrade(mb, line, lod);

    // Soil, hedge, shrubs.
    if (lod < 2) mb.cap('grass', [rect((b - a) / 2 - 0.2, d / 2 - 0.15, (a + b) / 2, d / 2)], HEIGHT.soil, { color: 0xa8b088, ao: 0.6 });
    const inset = lod === 0 ? 0.09 : 0;
    // The hedge leaves room for the cabinet.
    for (const [from, to] of lod === 2 ? [[a + 0.5, b - 0.5]] : [[a + 0.5, cabinet - 0.5], [cabinet + 0.5, b - 0.5]]) {
      leafy(mb, rect((to - from) / 2 - inset, HEDGE.half - inset, (from + to) / 2, HEDGE.z), HEIGHT.soil, HEIGHT.hedge - inset, lod === 0 ? 0x4b5f30 : 0x6d8745);
      if (lod === 0) clippedTwigs(mb, rng, [[to - 0.12, HEDGE.z], [from + 0.12, HEDGE.z]], HEDGE.half, HEIGHT.rail - 0.22, HEIGHT.hedge);
    }
    if (lod < 2) {
      for (let x = a + 1; x < b - 0.8; x += rng.range(1.1, 2.6) * (lod ? 1.7 : 1)) shrub(mb, rng, x, HEIGHT.soil - 0.03, rng.range(1.4, 2.7), rng.range(1.3, 2.0), lod, { blooms: 0, leaves: [0x5c7440, 0x66803f, 0x4f673a] });
      mb.box('metal_painted', cabinet - 0.36, HEIGHT.soil, HEDGE.z - 0.25, cabinet + 0.36, HEIGHT.cabinet, HEDGE.z + HEDGE.half + 0.06, { faces: 'xXYzZ', color: 0xc6cbc9 });
    }
  });
  const solid = (halfX, halfZ, x, z, top) => work.solid('planted-strip', rect(halfX, halfZ, x, z), road, road + top, frame);
  const [middle, half] = [(a + b) / 2, (b - a) / 2];
  solid(half, d / 2, middle, d / 2, HEIGHT.wall);
  solid(half, THICK / 2, middle, d - THICK / 2, HEIGHT.rail);
  for (const x of [a + THICK / 2, b - THICK / 2]) solid(THICK / 2, d / 2, x, d / 2, HEIGHT.rail);
  solid(half - 0.5, HEDGE.half, middle, HEDGE.z, HEIGHT.hedge);
  solid(0.36, 0.36, cabinet, HEDGE.z + 0.11, HEIGHT.cabinet);
  work.rests('planted strip south of the Lion Gate: low wall, balustrade, hedge, cabinet', 'derived', 'two photographs of 25 September 2026, 5.0 +/- 0.8 m deep, heights +/- 0.1 m; its ends and the shrubs are modelled');
}

/** Short square posts under a rail, with a broader one every few metres and at the corners. */
function balustrade(mb, line, lod) {
  const [y0, y1] = [HEIGHT.wall, HEIGHT.rail];
  const at = -THICK / 2 + 0.02; // middle of the rail, measured from the face of the wall
  onEdges(mb, line, 0, false, (half, i) => {
    const rear = i === 1 ? '' : 'Z'; // the two ends are also seen from behind, across the bed
    mb.box(STONE, -half + 0.02, y1 - 0.1, at - 0.09, half - 0.02, y1, at + 0.09, { faces: (lod === 0 ? 'xXyYz' : 'xXYz') + rear, color: COPING });
    if (lod) return mb.quad(STONE, [-half, y0, at], [half, y0, at], [half, y1 - 0.1, at], [-half, y1 - 0.1, at], { color: COPING, ao: 0.45 });
    const bays = Math.max(1, Math.round((2 * half) / 4.7));
    const bay = (2 * half - 0.3) / bays;
    for (const k of range(bays + 1)) {
      const x = -half + 0.15 + k * bay;
      mb.box(STONE, x - 0.15, y0, at - 0.13, x + 0.15, y1 + 0.03, at + 0.13, { faces: `xXYz${rear}`, color: COPING });
      if (k === bays) break;
      const n = Math.round(bay / 0.36);
      for (let m = 1; m < n; m++) mb.box(STONE, x + (m * bay) / n - 0.055, y0, at - 0.05, x + (m * bay) / n + 0.055, y1 - 0.1, at + 0.05, { faces: `xXz${rear}`, color: COPING, ao: 0.8 });
    }
  });
}
