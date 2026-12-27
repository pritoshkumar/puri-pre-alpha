// The forecourt of the Lion Gate: two rows of ochre steel barricades on both sides of the way to the gate, along which people stand,
// poles with loudspeakers and a display that is switched off. MODELLED: photographs of September 2026 show two such rows, a few
// zinc-coated sections and horn loudspeakers before the gate (docs/references/street.md); where exactly they stand and how far they
// reach is not known. No row crosses a walking line: at least three metres stay open wherever people walk through.

import { Rng } from '../shared/rng.js';
import { box, gap } from './placing.js';
import { DISPLAY, HORNS, OCHRE, SECTION, ZINC } from './plaza_models.js';
import { AWAY, ROWS, onCourt } from './plaza_plan.js';
import { disc, putUp, rect } from './scenes.js';
import { tileKeyAt } from './site.js';

const OPEN = 1.5; // m on each side of a walking line

/** The sections end to end, each a little out of line. */
function sections() {
  const out = [];
  ROWS.forEach(({ from, off, by, n, gap: missing }, k) => {
    const rng = new Rng('row', k);
    let [s, w, last] = [from, off, null];
    for (let i = 0; i < n; i++) {
      // Back towards the line of the row, and somewhat to and fro.
      const turn = Math.max(-0.09, Math.min(0.09, (off - w) * 0.12 + rng.range(-0.055, 0.055)));
      const [c, d] = [Math.cos(turn), Math.sin(turn)];
      let at = null;
      for (let reach = SECTION.x; !at || (last && gap(at.o, last, 0.1) < 0.02); reach += 0.004) {
        const { x, z } = onCourt(s + by * c * reach, w + d * reach);
        const yaw = AWAY + (by > 0 ? turn : -turn);
        at = { x, z, yaw, o: box(x, z, SECTION.x, SECTION.z, yaw), end: reach + SECTION.x };
      }
      last = at.o;
      s += by * c * at.end;
      w += d * at.end;
      if (missing.includes(i)) continue;
      // One stretch is of zinc-coated pipe, and now and then one section between the others.
      const zinc = (k === 1 && i >= n - 4) || rng.chance(0.07);
      out.push({ ...at, tint: rng.pick(zinc ? ZINC : OCHRE), key: tileKeyAt(at.x, at.z) });
    }
  });
  return out;
}
let made = null;

/** Loudspeakers and the display: metres along the wall, metres off it, turned away from the gate. */
const OTHERS = [
  { s: 80.5, off: 15.4, yaw: 0.2, scene: () => horn(3, [0.4, 2.3, -1.4]) },
  { s: 118, off: 15.4, yaw: 0, scene: () => horn(2, [-0.3, 1.7]) },
  { s: 68.5, off: 4.4, yaw: -0.3, scene: () => ({ ground: { z: 0, halfX: DISPLAY.x, halfZ: DISPLAY.z }, items: [], single: [['display', 0, 0, 0, {}]], solids: [rect('prop:display', 0, 0, DISPLAY.x, DISPLAY.z, DISPLAY.height)] }) },
];
const horn = (n, turns) => ({ ground: { z: 0, halfX: HORNS.foot, halfZ: HORNS.foot }, items: [], single: [['horns', 0, 0, 0, { n, turns }]], solids: [disc('prop:loudspeaker', 0, 0, HORNS.foot + 0.01, HORNS.height)] });

/** @param {import('./scenes.js').Placed} out @param {import('./placing.js').Plot} plot @param {any[]} landmarks */
export function putPlaza(out, plot, landmarks) {
  if (!landmarks.some((l) => l.id === 'lion-gate')) return;
  const rules = { zone: true, landmark: true, walk: OPEN, apart: 0 };
  const { x, z, foot, height } = SECTION;
  for (const { key, tint, ...at } of (made ??= sections())) {
    if (key !== plot.site.key) continue;
    putUp(out, plot, { ground: { z: 0, halfX: x, halfZ: foot }, items: [['street_barricade_plaza', 0, 0, 0, tint]], solids: [rect('prop:barricade_plaza', 0, 0, x, z, height)] }, at, { ...rules, still: true });
  }
  for (const { s, off, yaw, scene } of OTHERS) {
    const at = onCourt(s, off);
    if (tileKeyAt(at.x, at.z) !== plot.site.key) continue;
    for (const [a, b] of [[0, 0], [1, 0], [-1, 0], [0, -0.5], [2, 0], [-2, 0], [0, 0.5]]) if (putUp(out, plot, scene(), { ...onCourt(s + a, off + b), yaw: AWAY + yaw }, { ...rules, apart: 0.02 })) break;
  }
}
