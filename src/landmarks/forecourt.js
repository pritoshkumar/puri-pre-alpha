// The two single-storey buildings clad in red-brown stone that stand against the outer wall on both sides of the Lion Gate.
// Closed exteriors: their shut doors stand on a plinth nobody can step onto, and nothing in them opens. Their boards are blank.
//
// Seen on two photographs from Wikimedia Commons, whose cameras were solved with the mapped gatehouse:
//   "Jagannath temple Puri.jpg", Subashdas123, 26 March 2024, CC0
//   "Jagannath Temple - Left view.jpg", Amitbalani, 25 September 2026, CC0
// The stone piers, red fields, shutters and lattice windows, the sloping eaves and the small battlements follow them; the sides,
// the rear and the roof are modelled. Left out: the steps in front, small figures, loudspeakers, names.

import { courtPlan, forecourtHouses } from './court_plan.js';
import { FORECOURT } from './facts.js';
import { moulded, pier, skin } from './geom.js';
import { closedDoor, dimmed, onEdges, PAINT, tintFor } from './ornament.js';
import { grain, stoneWear } from './wear.js';

const STONE = Object.freeze({ material: 'stone_khondalite', color: tintFor('stone_khondalite', 0x74625a), scale: 1.25 });
const PIER = tintFor('stone_khondalite', 0x817066);
const ROOF = tintFor('stone_khondalite', 0x7f6e65);
const RED = 0x7d3a34;
const FLOOR = 0.95; // m, top of the plinth. derived: foot of the door on the photograph of 2026
const HEAD = 4.62; // top of the piers

/**
 * What the fronts show, from left to right in the frame of the gatehouse. Piers: middle, half width. derived, +/- 0.2 m.
 * leaf: dark brown wood of the doors, so that they come out as measured on a photograph of September 2026.
 * @type {Record<string, {piers: number[][], fields: Array<{x: number, half: number, form: 'door' | 'lattice' | 'shutter', leaf?: number}>}>}
 */
const FRONTS = Object.freeze({
  'forecourt-north': { piers: [[8.95, 0.36], [11.95, 0.36], [14.75, 0.36], [17.75, 0.36]], fields: [{ x: 10.45, half: 0.72, form: 'door', leaf: 0x462b1a }, { x: 13.35, half: 0.48, form: 'lattice' }, { x: 16.25, half: 0.5, form: 'shutter' }] },
  'forecourt-south': { piers: [[-12.15, 0.45], [-9.75, 0.38], [-7.5, 0.38]], fields: [{ x: -10.9, half: 0.48, form: 'lattice' }, { x: -8.62, half: 0.6, form: 'door', leaf: 0x3a271d }] },
});

/** Adds both buildings to the Lion Gate. */
export function buildForecourt(work) {
  const { lod, mb } = work;
  for (const house of forecourtHouses(courtPlan((id) => work.find(id)))) {
    const { id, frame, from, to, front, back } = house;
    const base = work.ground(...frame.out([(from + to) / 2, front]));
    mb.within(frame.matrix(base), () => building(mb, house, lod));
    work.solid(id, [[from, back[0]], [to, back[1]], [to, front], [from, front]], base, base + FORECOURT.top, frame);
  }
  work.rests(
    'two single-storey buildings beside the Lion Gate',
    'derived',
    'position from two photographs, about +/- 0.5 m: Subashdas123, 26 March 2024, CC0, and Amitbalani, 25 September 2026, CC0 (Wikimedia Commons); depth, rear and roof modelled where the photographs do not show them; boards left blank',
  );
}

function building(mb, { id, from, to, front, back }, lod) {
  const { plinth: p, eave, roof, top } = FORECOURT;
  const outline = [[to, back[1]], [to, front], [from, front], [from, back[0]]];
  const open = { closed: false };
  const wear = stoneWear(id, { column: [1.5, 4, Infinity][lod], ochre: 0 });
  const stone = (levels, look) => skin(mb, STONE.material, levels, { ...open, scale: STONE.scale, color: STONE.color, wear, ...look });
  const steps = (rows) => moulded(outline, rows, open);

  // Plinth, wall, and the beam under the eaves.
  stone(steps(lod === 0 ? [[0, 0, 0.55, 0.9], [0, FLOOR - 0.16, 1, 0.3], [-0.03, FLOOR - 0.13, 0.7, 0.5], [-0.03, FLOOR - 0.03], [0, FLOOR, 1, 0.2], [-p, FLOOR, 0.7, 0.5]] : [[0, 0, 0.55, 0.8], [0, FLOOR, 1, 0.2], [-p, FLOOR, 0.7, 0.5]]));
  stone(steps([[-p, FLOOR, 0.6, 0.6], [-p, FLOOR + 0.7, 1, 0.1], [-p, HEAD, 0.75, 0.3]]), { wander: 0.03 });
  skin(mb, 'plaster', steps([[-p, HEAD, 0.6], [0.02 - p, HEAD, 0.7], [0.02 - p, eave - 0.1, 0.5]]), { ...open, color: RED });

  // Eaves of stone slabs that slope up to the parapet, its low scalloped edge, flat roof.
  const lip = 0.35 - p;
  const rise = lod === 2 ? [[lip, eave - 0.1, 0.5, 0.5], [lip, eave, 0.9, 0.3], [-p - 0.08, roof - 0.12, 0.9, 0.5], [-p - 0.08, top - 0.12, 1, 0.3]]
    : [[0.02 - p, eave - 0.1, 0.35], [lip, eave - 0.06, 0.5, 0.4], [lip, eave + 0.03, 1, 0.2], [-p + 0.02, roof - 0.16, 0.8, 0.5], [-p + 0.02, roof - 0.06, 0.9, 0.4], [-p - 0.08, roof - 0.04, 0.8, 0.5], [-p - 0.08, roof, 1, 0.3]];
  stone(steps(rise), { color: ROOF });
  const crest = moulded(outline, [[-p - 0.08, 0]], open)[0].ring;
  if (lod < 2) scallops(mb, crest, roof, top - roof, lod);
  mb.cap('roof_terrace', [crest], lod < 2 ? roof - 0.02 : top - 0.12, {});
  if (lod === 2) return;

  const { piers, fields } = FRONTS[id];
  const face = front - p;
  for (const [x, half] of piers) shaft(mb, half, 0.12, lod, x, face);
  for (const field of fields) mb.within([1, 0, 0, field.x, 0, 1, 0, 0, 0, 0, 1, face], () => opening(mb, field, lod));
  // The two sides: a pier at each end. modelled
  onEdges(mb, [[to - p, back[1]], [to - p, face], [from + p, face], [from + p, back[0]]], 0, false, (half, edge) => {
    if (edge === 1) return;
    for (const s of [1, -1]) shaft(mb, 0.36, 0.1, lod, s * (half - 0.5), 0);
  });
}

/** Edge of the parapet: rounded stones side by side that touch up to half their height, seen from both sides. */
const SCALLOP = Object.freeze({ pitch: 0.34, thickness: 0.16, head: Object.freeze([[1, 0.5], [0.72, 0.88], [0, 1], [-0.72, 0.88], [-1, 0.5]]) });
function scallops(mb, line, y, height, lod) {
  const { pitch, thickness, head } = SCALLOP;
  onEdges(mb, line, y, false, (half, edge) => {
    const count = Math.round((2 * half) / pitch);
    const a = half / count;
    for (let k = 0; k < count; k++) {
      const x = (2 * k + 1) * a - half;
      const tall = height * (0.94 + 0.1 * grain(5, edge, k));
      const front = [[-1, 0], [1, 0], ...head].map(([u, v]) => [x + u * a, v * tall, 0]);
      const look = { color: dimmed(ROOF, 0.9 + 0.1 * grain(6, edge, k)), uvOrigin: [x * 3.1, 0.06] };
      mb.face(STONE.material, front, look);
      const rear = front.map(([u, v]) => [u, v, -thickness]);
      mb.face(STONE.material, rear.slice().reverse(), look);
      if (lod === 0) for (let i = 2; i + 1 < front.length; i++) mb.face(STONE.material, [front[i], rear[i], rear[i + 1], front[i + 1]], look);
    }
  });
}

/** Square stone pier with foot and head against a wall. */
function shaft(mb, half, depth, lod, x, z) {
  const rows = lod === 0
    ? [[0.02, FLOOR, 0.6, 0.5], [0.02, FLOOR + 0.26], [0, FLOOR + 0.3, 0.8, 0.3], [0, HEAD - 0.62, 1, 0.1], [0.025, HEAD - 0.56, 0.8], [0.025, HEAD - 0.46], [0, HEAD - 0.42, 0.7], [0, HEAD - 0.26], [0.03, HEAD - 0.14, 0.8], [0.03, HEAD]]
    : [[0, FLOOR, 0.7, 0.3], [0, HEAD]];
  skin(mb, STONE.material, moulded(pier(half - 0.03, depth, x, z), rows, { closed: false }), { closed: false, scale: STONE.scale, color: PIER, wear: stoneWear(`pier-${x.toFixed(1)}`, { ochre: 0.03 }) });
}

/** A field of the front between two piers: painted dark red above, with a shut door, a lattice or a shutter below. */
function opening(mb, { half, form, leaf }, lod) {
  const red = { color: RED };
  const frame = (w, y0, y1) => {
    // Stone frame, 7 cm wide and 5 cm proud.
    if (lod) return;
    const [a, d] = [0.07, 0.05];
    const look = { color: PIER };
    mb.box(STONE.material, -w - a, y0, 0, -w, y1 + a, d, { faces: 'xXz', ...look });
    mb.box(STONE.material, w, y0, 0, w + a, y1 + a, d, { faces: 'xXz', ...look });
    mb.box(STONE.material, -w, y1, 0, w, y1 + a, d, { faces: 'yYz', ...look });
    mb.box(STONE.material, -w - a, y0 - a, 0, w + a, y0, d, { faces: 'xXYz', ...look });
  };
  if (form === 'door') {
    // Flattened, so that the frame stays behind the edge of the plinth.
    mb.within([1, 0, 0, 0, 0, 1, 0, FLOOR, 0, 0, 0.7, 0], () => closedDoor(mb, { half, height: 1.95, lod, leaf, frame: 0x8d7165, trim: 0xa88c7c }));
    mb.quad('plaster', [-half - 0.3, 3.3, 0.012], [half + 0.3, 3.3, 0.012], [half + 0.3, 4.5, 0.012], [-half - 0.3, 4.5, 0.012], red);
    // The board is there, its lettering is left out.
    mb.box('metal_painted', -0.52, 3.55, 0.012, 0.52, 3.93, 0.05, { faces: lod ? 'z' : 'xXyYz', color: PAINT.signBrown });
    return;
  }
  const [low, high] = form === 'shutter' ? [FLOOR + 0.1, 3.9] : [1.75, 3.85];
  frame(half, low, high);
  if (form === 'shutter') {
    mb.quad('plaster', [-half, low, 0.012], [half, low, 0.012], [half, high, 0.012], [-half, high, 0.012], red);
    if (lod === 0) mb.box('plaster', -0.012, low, 0.012, 0.012, high, 0.03, { faces: 'xXz', color: 0x5e2a26 });
    return;
  }
  // Lattice: crossed bars before a dark ground, under a red field.
  const sill = low + 1.15;
  mb.quad('plaster', [-half, sill, 0.012], [half, sill, 0.012], [half, high, 0.012], [-half, high, 0.012], red);
  mb.quad('interior_dark', [-half, low, 0.008], [half, low, 0.008], [half, sill, 0.008], [-half, sill, 0.008], {});
  if (lod) return;
  const bar = { color: 0xa7897a };
  const n = 7;
  for (let k = 1; k < n; k++) {
    const x = -half + (2 * half * k) / n;
    mb.quad('plaster', [x - 0.02, low, 0.03], [x + 0.02, low, 0.03], [x + 0.02, sill, 0.03], [x - 0.02, sill, 0.03], bar);
    const y = low + ((sill - low) * k) / n;
    mb.quad('plaster', [-half, y - 0.02, 0.028], [half, y - 0.02, 0.028], [half, y + 0.02, 0.028], [-half, y + 0.02, 0.028], bar);
  }
}
