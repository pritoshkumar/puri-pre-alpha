// Aruna Stambha: the sixteen-sided chlorite pillar in front of the Lion Gate. Sizes published, the order of its mouldings after
// photographs of 1890 to 2026 (docs/references/landmarks.md). A plain bud stands on its capital in place of the small figure there.

import { drawArunaCapital, drawArunaBand } from './aruna_trial.js';
import { gateHouse } from './court_plan.js';
import { PILLAR } from './facts.js';
import { FRIEZE, moulded, polygonRing, rect, skin } from './geom.js';
import { onEdges, tintFor, turned } from './ornament.js';
import { stoneWear } from './wear.js';
import { groundOf } from './work.js';

/** Where the pillar stands: on the axis of the Lion Gate. @returns {import('./geom.js').Frame} */
export function pillarFrame(find) {
  const gate = find('lion-gate');
  const mapped = find('aruna-pillar');
  const house = gateHouse('east', gate?.rings?.[0], gate ? [gate.x, gate.z] : [(mapped?.x ?? 0) - PILLAR.fromGate - 9, mapped?.z ?? 0]);
  return house.frame.at(0, house.halfLength + PILLAR.fromGate);
}

export const PILLAR_BASE = 1.75; // m, half side of the lowest step; modelled

/** Chlorite, darker where it is carved, dusty on the ledges. The tint takes the green out of the material: photographs show a neutral grey. */
const DARK = Object.freeze({ carved: tintFor('stone_carved', 0x5e5d5a), plain: 0xfff2f8 });
/** Cloth wound round the foot of the shaft: three lengths over one another, as on photographs of 2026. From bottom to top. */
const CLOTH = Object.freeze([
  { ground: 0xd8a63c, pattern: 0xb98427, hem: 0xf0e2b0 },
  { ground: 0xeee9da, pattern: 0xb79a3e, hem: 0xf4f0e4 },
  { ground: 0xf1ece4, pattern: 0xa8443a, hem: 0xd9a63f },
]);
const FINIAL = 0.3; // m, the bud above the published height of the capital
const STEP = Object.freeze({ material: 'stone_khondalite', color: tintFor('stone_khondalite', 0x9a8f86) });
/** Surface pilot: the same two steps in the khondalite slabs of the Odisha surface kit, in the kit's own colour. Shape and solids stay. */
const STEP_PILOT = Object.freeze({ material: 'pilot_stone', color: 0xffffff });

/**
 * Mouldings of the block, bottom to top: [half side, height, visibility, dust, band]. A band names the ornament of the face above.
 * Heights as shares of the plinth above the steps, half sides in metres; the widest band has the published side of 7 ft 9 in.
 */
const BLOCK = [
  [1.18, 0, 0.6, 0.3], [1.18, 0.05, 1, 0.5], [1.12, 0.06, 0.6, 0.2, 'panels'], [1.12, 0.24, 1, 0.1], [1.18, 0.25, 0.6, 0.1], [1.18, 0.29, 1, 0.7],
  [1.03, 0.3, 0.5, 0.2, 'vine'], [1.03, 0.43, 1, 0.1], [1.1, 0.44, 0.6, 0.1, 'petals'], [0.98, 0.555, 1, 0.5], [0.9, 0.56, 0.45, 0.4], [0.9, 0.61, 0.45], [1.0, 0.62, 0.5, 0.1, 'beads'], [1.0, 0.665, 1, 0.6],
  [0.88, 0.675, 0.45, 0.3], [0.88, 0.72, 0.45], [0.95, 0.73, 0.6, 0.1, 'vine'], [0.95, 0.835, 1, 0.1], [1.04, 0.85, 0.5, 0.1], [1.04, 0.885, 1, 0.6], [0.62, 1, 0.9, 0.3],
];

export function buildPillar(work) {
  const { lod, mb } = work;
  const frame = pillarFrame((id) => work.find(id));
  const base = groundOf(work, frame);
  const { plinthSide, plinth, shaft, shaftRadius: r, capital, sides } = PILLAR;
  const half = plinthSide / 2;
  const y1 = plinth + shaft;
  const top = y1 + capital;
  const foot = 0.42; // top of the two steps

  mb.within(frame.matrix(base), () => {
    if (lod === 2) farPillar(mb, { half, r, plinth, y1, top });
    else {
      const wear = stoneWear('aruna-steps', { column: 0.6, ochre: 0.05 });
      const step = work.pilot ? STEP_PILOT : STEP;
      // The fifth number names a course of the old texture; the slabs of the kit have none, there the texture runs on in metres.
      const rows = [[PILLAR_BASE - half, 0, 0.5, 0.3, 5], [PILLAR_BASE - half, 0.17, 0.95], [PILLAR_BASE - half - 0.03, 0.2, 1, 0.1], [0.3, 0.2, 0.6, 0.5, 1], [0.3, 0.39, 0.95], [0.27, foot, 1, 0.1], [-0.2, foot, 0.5, 0.6]];
      skin(mb, step.material, moulded(rect(half, half), work.pilot ? rows.map((row) => row.slice(0, 4)) : rows), { color: step.color, wear });
      block(mb, lod, half, foot, plinth, work.pilot);
      if (lod === 0) shaftAndCapital(mb, { r, sides, plinth, y1, top, trial:work.pilot });
      else {
        const ring = (k) => polygonRing(8, r * k, Math.PI / 8);
        const rows = [[1.75, plinth, 0.6], [1.75, plinth + 0.12], [1.05, plinth + 0.34, 0.8], [1, plinth + 0.36], [0.96, y1 - 0.1], ...(work.pilot ? [[1, y1]] : [[1.2, y1], [0.98, y1 + 0.08, 0.7], [1.35, y1 + 0.3, 0.8]])];
        skin(mb, 'stone_chlorite', rows.map(([k, y, ao]) => ({ ring: ring(k), y, ao })), { color: DARK.plain });
        if(work.pilot) drawArunaCapital(mb,lod); else {
          mb.box('stone_chlorite', -0.57, y1 + 0.3, -0.57, 0.57, y1 + 0.45, 0.57, { faces: 'xXyYzZ', color: DARK.plain });
          skin(mb, 'stone_chlorite', moulded(rect(0.46, 0.46), [[0, y1 + 0.45], [0, top - 0.12], [-0.3, top]]), { color: DARK.plain });
        }
        mb.lathe('stone_chlorite', [[0.12, top - 0.02], [0, top + FINIAL]], 5, { color: DARK.plain });
      }
      cloth(mb, lod, r, plinth + 0.34, 4.68);
    }
  });

  work.solid('steps', rect(PILLAR_BASE, PILLAR_BASE), base, base + 0.2, frame);
  work.solid('plinth', rect(half + 0.3, half + 0.3), base, base + 0.42, frame);
  work.solid('pillar', rect(half, half), base, base + plinth, frame);
  work.post('pillar', frame.x, frame.z, r * 1.5, base + plinth, base + top);
  work.label(work.landmark.name ?? { en: 'Aruna Stambha' }, frame.x, base + 5, frame.z, 'landmark', { src: work.landmark.src });
  work.rests('pillar: 10.26 m, sixteen sides, plinth 2.36 m square and 1.83 m high, shaft 7.67 m', 'published');
  work.rests('place 9.4 m in front of the porch', 'derived', 'two photographs (+/- 0.9 m) and the 1910 plan (10.8 m); the OSM point is 23 m away, Wikipedia says 6.1 m');
  work.rests('order of the mouldings, capital with square abacus', 'derived', 'photographs of 1890 to 2024; the ornament itself is modelled');
  work.rests('cloth round the foot of the shaft, 2.5 m high, white, gold and red', 'derived', 'two photographs of September 2026; its pattern is modelled. On a photograph of 2024 the shaft is bare');
  work.rests('two steps, bud on the capital', 'modelled', 'the bud of 0.3 m stands above the published height, in place of the small figure of Aruna, which is not shown');
}

/** Carved plinth: mouldings that step out in the middle of every side, a crouching lion on each slope of the top. */
function block(mb, lod, half, foot, plinth, trial=false) {
  const h = plinth - foot;
  const k = half / 1.18;
  const wear = stoneWear('aruna-plinth', { column: Infinity, patch: 0.1, ochre: 0 });
  const levels = (scale, rows) => rows.map(([s, t, ao, soil, band]) => ({ ring: scale(s * k), y: foot + t * h, ao, soil, course: band }));
  const rows = lod === 0 ? BLOCK : BLOCK.filter((_, i) => [0, 1, 2, 3, 5, 6, 7, 9, 10, 11, 13, 14, 16, 17, 19, 20].includes(i));
  // The corners stand back a little behind the middle of each side.
  const plan = (s) => {
    if (lod) return rect(s, s);
    const [a, b] = [s * 0.56, s - 0.07];
    return [[-a, -s], [a, -s], [a, -b], [b, -b], [b, -a], [s, -a], [s, a], [b, a], [b, b], [a, b], [a, s], [-a, s], [-a, b], [-b, b], [-b, a], [-s, a], [-s, -a], [-b, -a], [-b, -b], [-a, -b]];
  };
  // Carved faces and smooth ones are different materials.
  const all = levels(plan, rows);
  for (let i = 0; i + 1 < all.length; i++) {
    const carved = all[i].course in FRIEZE;
    const bandTrial=trial && lod===0 && i===16;
    skin(mb, bandTrial ? 'pilot_aruna_chlorite_v3' : carved ? 'stone_carved' : 'stone_chlorite', [all[i], all[i + 1]], { color: bandTrial ? 0xffffff : carved ? DARK.carved : DARK.plain, wear });
    if(bandTrial) drawArunaBand(mb,0.95*k);
  }
  mb.cap('stone_chlorite', [all.at(-1).ring], plinth, { ao: 0.7 });
  if (lod) return;
  onEdges(mb, rect(0.8 * k, 0.8 * k), foot + 0.94 * h, true, () => mb.within([0.2, 0, 0, 0, 0, 0.2, 0, 0, 0, 0, 0.2, 0], () => crouching(mb)));
}

/** Small lion lying on its belly, facing outwards, one unit high. */
function crouching(mb) {
  const look = { color: DARK.carved };
  const m = 'stone_chlorite';
  mb.tube(m, [[0, 0.3, -1.1], [0, 0.42, -0.5], [0, 0.45, 0.2]], [0.3, 0.42, 0.4], 7, { caps: true });
  mb.tube(m, [[0, 0.55, 0.1], [0, 0.7, 0.45], [0, 0.62, 0.75]], [0.42, 0.38, 0.2], 8, { caps: true });
  for (const s of [1, -1]) {
    mb.tube(m, [[s * 0.35, 0.3, 0.1], [s * 0.36, 0.05, 0.5], [s * 0.34, 0.0, 0.95]], [0.17, 0.13, 0.12], 6, { caps: true });
    mb.tube(m, [[s * 0.28, 0.98, 0.35], [s * 0.34, 1.14, 0.32]], [0.1, 0.04], 5, look);
  }
}

/** Polished shaft with flat facets on a lotus foot; two rings, a short bell of petals, a broad thin slab, a smaller block, a bud. */
function shaftAndCapital(mb, { r, sides, plinth, y1, top, trial=false }) {
  const [stone, color] = ['stone_chlorite', DARK.plain];
  const ring = (k) => polygonRing(sides, r * k, Math.PI / sides);
  const lotus = (rows, ribs = 16) => turned(mb, stone, rows.map(([k, y, ao = 1, ...rest]) => [k * r, y, ao, ...rest]), { ribs, perRib: 3, depth: 0.09, creviced: 0.6, color });
  lotus([[1.75, plinth, 0.5], [1.98, plinth + 0.05], [1.85, plinth + 0.13], [1.35, plinth + 0.2, 0.9], [1.2, plinth + 0.21, 0.6]]);
  lotus([[1.2, plinth + 0.21, 0.6], [1.42, plinth + 0.25], [1.32, plinth + 0.33], [1.02, plinth + 0.38, 0.8]]);
  skin(mb, stone, [[1, plinth + 0.36, 0.7], [1, plinth + 1.2], [0.96, y1 - 0.14], ...(trial ? [[1,y1]] : [])].map(([k, y, ao]) => ({ ring: ring(k), y, ao })), { color });
  if(trial){
    drawArunaCapital(mb,0);
    // Existing modeled bud, unchanged; no unverified Aruna deity introduced.
    turned(mb, stone, [[0.12, top - 0.01, 0.7], [0.12, top + 0.035, 1, 0, true], [0.075, top + 0.05, 0.7], [0.1, top + 0.13], [0.06, top + 0.22], [0, top + FINIAL]], { segments: 10, color });
    return;
  }
  const smooth = (rows) => turned(mb, stone, rows.map(([k, y, ao = 1]) => [k * r, y, ao]), { segments: 24, color });
  smooth([[0.85, y1 - 0.14, 0.5], [1.14, y1 - 0.11], [1.22, y1 - 0.05], [1.14, y1 + 0.01], [0.94, y1 + 0.03, 0.5], [1.12, y1 + 0.06, 0.8], [1.2, y1 + 0.11], [1.1, y1 + 0.16], [0.95, y1 + 0.17, 0.5]]);
  lotus([[0.96, y1 + 0.17, 0.5], [1.16, y1 + 0.21], [1.42, y1 + 0.3, 0.8], [1.4, y1 + 0.33, 0.5]]);
  // Slab with a projecting middle on each side, and a block with sloping shoulders on it.
  const plan = (s) => {
    const [m, b] = [s * 0.55, s - 0.04];
    return [[-m, -s], [m, -s], [m, -b], [b, -b], [b, -m], [s, -m], [s, m], [b, m], [b, b], [m, b], [m, s], [-m, s], [-m, b], [-b, b], [-b, m], [-s, m], [-s, -m], [-b, -m], [-b, -b], [-m, -b]];
  };
  const [a0, a1] = [y1 + 0.33, y1 + 0.47];
  const levels = [[0.4, a0, 0.35], [0.54, a0 + 0.03, 0.55], [0.57, a0 + 0.05, 0.9], [0.57, a1 - 0.02, 1], [0.55, a1, 1], [0.44, a1 + 0.01, 0.6], [0.45, a1 + 0.03, 0.7], [0.45, top - 0.13, 1], [0.3, top - 0.02, 1], [0.11, top, 1]];
  skin(mb, stone, levels.map(([s, y, ao]) => ({ ring: plan(s), y, ao })), { color });
  mb.cap(stone, [plan(0.4)], a0, { up: false, ao: 0.35, color });
  turned(mb, stone, [[0.12, top - 0.01, 0.7], [0.12, top + 0.035, 1, 0, true], [0.075, top + 0.05, 0.7], [0.1, top + 0.13], [0.06, top + 0.22], [0, top + FINIAL]], { segments: 10, color });
}

/** Three lengths of cloth wound round the foot of the shaft, each hanging a little over the one below. */
function cloth(mb, lod, r, y0, y1) {
  const u = (y1 - y0) / CLOTH.length;
  const n = [16, 8][lod];
  CLOTH.forEach(({ ground, pattern, hem }, i) => {
    const [foot, head] = [y0 + i * u - (i ? 0.06 : 0), y0 + (i + 1) * u];
    const [wide, slim] = [r * 1.2 - i * 0.004, r * 1.06];
    const round = (rows, color) => mb.lathe('fabric', rows, n, { smooth: lod === 0, color });
    round([[wide, foot], [wide - 0.004, foot + 0.045]], hem);
    round(lod ? [[wide - 0.004, foot + 0.045], [slim, head]] : [[wide - 0.004, foot + 0.045], [wide - 0.022, foot + 0.3 * u], [slim + 0.008, foot + 0.75 * u], [slim, head]], ground);
    if (lod) return;
    // Small lozenges, by turns.
    const rows = 5;
    for (let row = 0; row < rows; row++) {
      const t = (row + 0.55) / rows;
      const y = foot + 0.045 + t * (head - foot - 0.045);
      const radius = (v) => wide + 0.006 + (slim - wide) * ((v - foot) / (head - foot));
      for (let k = 0; k < n; k++) {
        const a = ((2 * k + (row % 2)) / n) * Math.PI;
        const point = (da, dy) => [Math.sin(a + da) * radius(y + dy), y + dy, Math.cos(a + da) * radius(y + dy)];
        const [w, h] = [0.13, 0.42 * (u / rows)];
        // Folded along the middle, so that it lies on the round cloth.
        mb.tri('fabric', point(w, 0), point(0, h), point(0, -h), { color: pattern });
        mb.tri('fabric', point(-w, 0), point(0, -h), point(0, h), { color: pattern });
      }
    }
  });
}

/** Outline for the farthest level. */
function farPillar(mb, { half, r, plinth, y1, top }) {
  const ring = (k) => polygonRing(8, r * k, Math.PI / 8);
  const look = { color: DARK.plain };
  skin(mb, 'stone_khondalite', moulded(rect(half, half), [[PILLAR_BASE - half, 0], [0.1, 0.42]]), STEP);
  skin(mb, 'stone_carved', moulded(rect(half, half), [[0, 0.42], [-0.12, plinth - 0.3], [-0.5, plinth]]), { color: DARK.carved });
  skin(mb, 'stone_chlorite', [[1, plinth - 0.05], [0.96, y1], [1.8, y1 + 0.35], [1.8, y1 + 0.5], [1.5, top - 0.1], [0.6, top], [0.2, top + FINIAL]].map(([k, y]) => ({ ring: ring(k), y })), look);
  mb.cap('stone_chlorite', [ring(0.2)], top + FINIAL, look);
}
