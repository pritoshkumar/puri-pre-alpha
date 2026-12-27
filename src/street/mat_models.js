// A low wooden platform with a cloth over it, from which flowers for the temple, clay lamps and other small things are sold: see
// wares.js. The seller sits on the ground behind it, on the side of -z. MODELLED. Origin on the ground under its middle.

import { THING } from './goods.js';

/** Half the size of the platform, and its height, which nobody can step over. */
export const MAT = Object.freeze({ x: 0.82, z: 0.26, top: 0.37 });
/** Metres behind its middle where the seller sits, as in src/people/fronts.js: his hands reach the platform. And what he takes. */
const PLACE = 0.72;
export const SEAT = 0.98;

/** The platform with the edge of its cloth hanging down, and what the seller sits on. */
function platform(mb, lod) {
  const { x, z, top } = MAT;
  mb.box(THING, -x, lod === 2 ? 0 : top - 0.17, -z, x, top, z, { faces: 'xXyzZ' });
  if (lod === 2) return;
  mb.box('wood', -x + 0.03, 0.03, -z + 0.03, x - 0.03, top - 0.17, z - 0.03, { faces: 'xXzZ', ao: 0.6 });
  for (const s of [-1, 1]) for (const t of [-1, 1]) mb.box('wood', s * (x - 0.06) - 0.035, 0, t * (z - 0.06) - 0.035, s * (x - 0.06) + 0.035, top - 0.17, t * (z - 0.06) + 0.035, { faces: 'xXzZ' });
  if (lod === 0) mb.quad(THING, [-x, top - 0.15, z + 0.003], [x, top - 0.15, z + 0.003], [x, top - 0.11, z + 0.003], [-x, top - 0.11, z + 0.003], { color: 0xd8d0c0 });
  mb.box('fabric', -0.24, 0, -PLACE - 0.25, 0.24, 0.02, -PLACE + 0.12, { color: 0xa98f63, faces: 'xXyzZ' });
}

export const MAT_MODELS = Object.freeze({ street_mat: platform });
