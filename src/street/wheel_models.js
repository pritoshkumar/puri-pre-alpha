// Motorcycles and scooters at the edge of a street: those of src/traffic, on their side stands and with the handlebar turned, and one
// below a cover. Many stand close together, so each level is the next coarser one of the same model.

import { MeshBuilder, rotationZ } from '../shared/mesh_builder.js';
import { mergeRig } from '../traffic/form.js';
import { rigs } from '../traffic/models.js';

const LEAN = -0.15; // rad, to the left
const PAINT = 'car_paint';
const DARK = { color: 0x25272a };

/** From 50 m on. */
const FAR = {
  motorcycle(mb) {
    for (const z of [-0.68, 0.7]) mb.box('rubber', -0.05, 0, z - 0.29, 0.05, 0.58, z + 0.29, { faces: 'xXzZ' });
    mb.box('plastic', -0.13, 0.24, -0.45, 0.13, 0.64, 0.4, { ...DARK, faces: 'xXzZ' });
    mb.box(PAINT, -0.13, 0.62, -0.05, 0.13, 0.9, 0.42, { faces: 'xXYzZ' });
    mb.box('plastic', -0.13, 0.62, -0.8, 0.13, 0.82, -0.05, { ...DARK, faces: 'xXYz' });
    mb.box('metal_painted', -0.36, 0.98, 0.28, 0.36, 1.06, 0.36, { ...DARK, faces: 'YzZ' });
  },
  scooter(mb) {
    for (const z of [-0.6, 0.64]) mb.box('rubber', -0.05, 0, z - 0.23, 0.05, 0.46, z + 0.23, { faces: 'xXzZ' });
    mb.box(PAINT, -0.19, 0.26, -0.84, 0.19, 0.74, -0.02, { faces: 'xXzZ' });
    mb.box('plastic', -0.16, 0.74, -0.78, 0.16, 0.84, 0, { ...DARK, faces: 'xXYzZ' });
    mb.box(PAINT, -0.21, 0.28, 0.34, 0.21, 1.02, 0.47, { faces: 'xXYzZ' });
    mb.box('plastic', -0.34, 0.98, 0.26, 0.34, 1.06, 0.34, { ...DARK, faces: 'YzZ' });
  },
};

const parked = (type, look) => (mb, lod) => {
  const one = new MeshBuilder();
  if (lod === 2) FAR[type](one);
  else mergeRig(rigs[type](lod + 1, look), { steer: -0.36 }, one);
  mb.append(one.build(), rotationZ(LEAN));
};

/** Half width, height of the hem and of the ridge of the cover along a motorcycle. */
const COVER = [[-1, 0.1, 0.42, 0.6], [-0.86, 0.22, 0.24, 0.8], [-0.4, 0.27, 0.2, 0.86], [0.04, 0.3, 0.19, 0.95], [0.36, 0.39, 0.2, 1.1], [0.62, 0.34, 0.22, 1.02], [0.86, 0.17, 0.3, 0.72], [0.98, 0.07, 0.42, 0.56]];
function cover(mb, lod) {
  // Close by, a row between any two of them, where the cloth sinks in.
  const rows = lod === 2 ? [COVER[0], COVER[3], COVER[4], COVER[7]] : lod === 1 ? COVER : COVER.flatMap((p, i) => (i ? [p.map((v, k) => (v + COVER[i - 1][k]) / 2 - (k % 2 ? 0.02 : 0)), p] : [p]));
  const across = [[-1, 0], [-0.94, 0.45], [-0.6, 0.86], [0, 1], [0.6, 0.86], [0.94, 0.45], [1, 0]].filter((_, i) => [true, i % 6 === 0 || i % 2, i % 3 === 0][lod]);
  const at = (i, j) => {
    const [[z, w, y0, y1], [u, v]] = [rows[i], across[j]];
    const fold = lod === 0 ? 0.022 * Math.sin(i * 2.4 + j * 1.9) : 0;
    const y = y0 + (y1 - y0) * v;
    return [u * w + fold - Math.sin(LEAN) * y, y + fold, z + fold];
  };
  const paint = { color: 0xffffff };
  for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j + 1 < across.length; j++) mb.quad('plastic', at(i + 1, j), at(i, j), at(i, j + 1), at(i + 1, j + 1), { ...paint, ao: across[j][1] + across[j + 1][1] < 0.6 ? 0.8 : 1 });
  for (const [i, back] of [[0, true], [rows.length - 1, false]]) {
    for (let j = 1; j + 1 < across.length; j++) {
      const [a, b, c] = [at(i, 0), at(i, j), at(i, j + 1)];
      if (back) mb.tri('plastic', a, c, b, paint);
      else mb.tri('plastic', a, b, c, paint);
    }
  }
  if (lod < 2) for (const z of [-0.66, 0.68]) mb.box('rubber', -0.05, 0, z - 0.2, 0.05, 0.3, z + 0.2, { faces: 'xXzZ' });
}

export const WHEEL_MODELS = Object.freeze({
  street_motorcycle: parked('motorcycle', 0),
  street_motorcycle_old: parked('motorcycle', 1),
  street_scooter: parked('scooter', 0),
  street_motorcycle_cover: cover,
});
export const WHEEL_PAINT = Object.freeze({ street_motorcycle: PAINT, street_motorcycle_old: PAINT, street_scooter: PAINT, street_motorcycle_cover: 'plastic' });
