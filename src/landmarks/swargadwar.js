// Swargadwar, the cremation ground by the sea, from the street only: its boundary wall, the shut portal and the roofs above
// the wall. Nothing that happens there is shown or hinted at, and nobody can enter.

import { withWinding } from '../shared/polygon.js';
import { compoundWall, flatBlock, longFrame, openShed } from './blocks.js';
import { faceOf, isRing, moulded, rect, skin } from './geom.js';
import { BOARD, board } from './ornament.js';

const WALL = Object.freeze({ height: 2.5, thickness: 0.3, color: 0xe2dbcc }); // modelled; higher than the eye of a walker
const PORTAL = Object.freeze({ half: 4.2, pier: 1.1, depth: 1.5, soffit: 4.9, top: 6.2, gate: 2.7 }); // modelled
const SHED_FROM = 700; // m2: a traced roof this large is an open shed, the others are one-storey buildings

export function buildSwargadwar(work) {
  const { landmark, lod, mb } = work;
  const mapped = isRing(landmark.rings?.[0]);
  const ring = withWinding(mapped ? landmark.rings[0] : rect(22, 36, landmark.x, landmark.z));
  const front = faceOf(ring, [0, 1]); // the side towards the beach road
  const y = work.ground(front.x, front.z);

  compoundWall(work, { ring, openings: [{ at: [front.x, front.z], half: PORTAL.half + PORTAL.pier / 2 }], y, coping: WALL.height, thickness: WALL.thickness, color: WALL.color });
  mb.within(front.matrix(y), () => portal(mb, lod));
  for (const s of [1, -1]) work.solid('portal', rect(PORTAL.pier / 2, PORTAL.depth / 2, s * (PORTAL.half + PORTAL.pier / 2), 0), y, y + PORTAL.top, front);
  work.solid('portal-lintel', rect(PORTAL.half, PORTAL.depth / 2), y + PORTAL.soffit, y + PORTAL.top, front);
  work.solid('portal-gate', rect(PORTAL.half, 0.08), y, y + PORTAL.gate, front);

  for (const { id, rings } of landmark.roofprints ?? []) {
    const outline = withWinding(rings[0]);
    const { halfLong, halfShort } = longFrame(outline);
    if (4 * halfLong * halfShort > SHED_FROM) openShed(work, { ring: outline, y, eave: 5.4, ridge: 8.4, color: 0xb9bdb8 });
    else flatBlock(work, { ring: outline, y, height: 3.7, color: 0xe4d9c2, key: id });
  }

  const stand = front.at(-(PORTAL.half + PORTAL.pier + 0.9 + BOARD.width / 2), 0.5);
  mb.within(stand.matrix(y), () => board(mb, lod));
  work.solid('notice-board', rect(BOARD.width / 2, BOARD.depth / 2 + 0.05, 0, -BOARD.depth / 2 - 0.05), y, y + BOARD.foot + BOARD.height, stand);
  work.notice('swargadwar', stand.x, y + BOARD.foot + BOARD.height / 2, stand.z, stand.yaw);
  const [lx, lz] = front.out([0, 1]);
  // The public name of the place, as in the architect's description and in the press; OSM's point has a longer descriptive one.
  work.label({ en: 'Swargadwar' }, lx, y + 4, lz, 'landmark', { src: 'published' });

  work.rests('ground, outline', mapped ? 'osm' : 'modelled');
  work.rests('roofs, outline', landmark.roofprints?.length ? 'overture' : 'modelled', 'traced roofs; their heights and that the largest is an open shed are modelled');
  work.rests('a plain concrete portal on the axis between the approach road and the beach', 'published', 'architect\'s description without dimensions; its size and its place in the wall towards the beach road are modelled');
  work.rests('boundary wall 2.5 m high, shut gate, notice', 'modelled');
}

/** Frame of plain concrete with a shut two-leaf gate. Front at +z. */
function portal(mb, lod) {
  const { half, pier, depth, soffit, top, gate } = PORTAL;
  const d = depth / 2;
  for (const s of [1, -1]) {
    const at = rect(pier / 2, d, s * (half + pier / 2), 0);
    const levels = moulded(at, lod === 0 ? [[0.08, 0, 0.6], [0.08, 0.5], [0, 0.56, 0.85], [0, soffit]] : [[0, 0, 0.6], [0, soffit]]);
    skin(mb, 'concrete', levels, {});
  }
  const reach = half + pier + 0.35;
  mb.box('concrete', -reach, soffit, -d - 0.1, reach, top, d + 0.1, { faces: 'xXyYzZ' });
  if (lod === 0) for (const y of [soffit + 0.42, soffit + 0.86]) mb.box('interior_dark', -reach + 0.2, y, d + 0.1, reach - 0.2, y + 0.03, d + 0.104, { faces: 'z' });
  const paint = { color: 0x6f746f };
  mb.box('metal_painted', -half, 0.08, -0.04, -0.02, gate, 0.04, { ...paint });
  mb.box('metal_painted', 0.02, 0.08, -0.04, half, gate, 0.04, { ...paint });
  if (lod) return;
  for (let k = 0; k < 24; k++) {
    const x = -half + 0.16 + (k * (2 * half - 0.32)) / 23;
    mb.box('metal_painted', x - 0.03, 0.14, 0.04, x + 0.03, gate - 0.06, 0.075, { faces: 'xXz', ...paint });
  }
}
