// The edge of the forecourt of the Lion Gate, along the outer wall of the temple: zinc-coated barricades in lines and put aside,
// benches, bins, two masts. MODELLED: no source gives the place of any of them. South of the gate the planted strip of
// src/landmarks takes the wall, and nothing stands before it. The rows of barricades before the gate are in plaza.js; who sells
// flowers and lamps sits at the outer edge, beside the street: see `court` in stalls.js.

import { Rng } from '../shared/rng.js';
import { SCENES } from './clutter.js';
import { MAST, SECTION, ZINC } from './plaza_models.js';
import { AWAY, WALL, onCourt } from './plaza_plan.js';
import { disc, putUp, rect } from './scenes.js';
import { tileKeyAt } from './site.js';

const CLEAR = 13; // m on both sides of the middle of the gate

/** Barricades end to end, not quite in line. */
const line = (n) => (rng) => {
  const pitch = 2 * SECTION.x + 0.03;
  const [half, side] = [((n - 1) * pitch) / 2, SECTION.z + 0.05];
  return {
    ground: { z: 0, halfX: half + SECTION.x, halfZ: SECTION.foot + 0.06 },
    items: Array.from({ length: n }, (_, i) => ['street_barricade_plaza', i * pitch - half, rng.range(-0.04, 0.04), rng.range(-0.03, 0.03), rng.pick(ZINC)]),
    solids: [rect('prop:barricades', 0, 0, half + SECTION.x, side, SECTION.height)],
  };
};
const mast = () => ({ ground: { z: 0, halfX: 0.32, halfZ: 0.32 }, items: [['street_mast', 0, 0, 0]], solids: [disc('prop:street_lamp', 0, 0, MAST.r, MAST.height)] });

/** What stands along the wall: metres from its northern end, metres off it, and what. */
const ALONG = [
  [8, 2.6, line(4)], [18, 2.4, () => SCENES.bins()], [23, 2.6, line(3)], [31, 2.4, mast], [36, 2.8, (rng) => SCENES.barricades(rng)],
  [43, 2.6, line(3)], [50, 2.3, () => SCENES.bench()], [53.5, 2.3, () => SCENES.bench()], [59, 2.4, () => SCENES.bins()],
  [142, 2.8, (rng) => SCENES.barricades(rng)], [147, 2.3, () => SCENES.bench()], [151.5, 2.4, mast], [157, 2.6, line(3)], [163, 2.4, () => SCENES.bins()],
];

const wishes = ALONG.map(([s, off, make], i) => { const { x, z } = onCourt(s, off); return { s, off, make, i, key: tileKeyAt(x, z) }; });

/** @param {import('./scenes.js').Placed} out */
export function putForecourt(out, plot, landmarks) {
  if (!landmarks.some((l) => l.id === 'lion-gate')) return;
  for (const { s, off, make, i, key } of wishes) {
    if (key !== plot.site.key) continue;
    const scene = make(new Rng('forecourt', i));
    // At the wall or a little off it, beside others that already stand there.
    search: for (const o of [0, 0.5, 1, 1.6, 2.4]) for (const d of [0, 0.7, -0.7, 1.4, -1.4, 2.4, -2.4, 3.6, -3.6]) {
      if (Math.abs(s + d - WALL.gate) < CLEAR + scene.ground.halfX) continue;
      if (putUp(out, plot, scene, { ...onCourt(s + d, off + o), yaw: AWAY }, { zone: true, landmark: true, apart: 0.3 })) break search;
    }
  }
}
