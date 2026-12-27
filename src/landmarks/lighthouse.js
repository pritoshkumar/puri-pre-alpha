// Puri Lighthouse: a round concrete tower with black and white bands. Sources disagree on height and colours; see rests().

import { bounds, withWinding } from '../shared/polygon.js';
import { isRing, polygonRing, range } from './geom.js';
import { closedDoor } from './ornament.js';

const HEIGHT = 25; // m to the top of the lantern. published [light-list] and OSM; the lighthouse authority's page says 40 m
const BANDS = 5; // modelled number; [light-list]: black and white bands
const BLACK = 0x34363a;
const WHITE = 0xf3f1ea;

export function buildLighthouse(work) {
  const { landmark, lod, mb } = work;
  const mapped = isRing(landmark.rings?.[0]);
  const ring = mapped ? withWinding(landmark.rings[0]) : polygonRing(19, 4.8).map(([x, z]) => [x + landmark.x, z + landmark.z]);
  const { minX, maxX, minZ, maxZ } = bounds(ring);
  const [cx, cz] = [(minX + maxX) / 2, (minZ + maxZ) / 2];
  const base = (maxX - minX + maxZ - minZ) / 4; // the mapped outline is that of a round base, 4.8 m in radius
  const y = work.ground(cx, cz);
  const n = [40, 18, 9][lod];

  const foot = 3.4; // one-storey round base; modelled
  const gallery = HEIGHT - 5.2;
  const [r0, r1] = [2.75, 2.05]; // modelled, from the mapped base
  const radius = (h) => r0 + ((r1 - r0) * (h - foot)) / (gallery - foot);

  mb.within([1, 0, 0, cx, 0, 1, 0, y, 0, 0, 1, cz], () => {
    mb.lathe('plaster', [[base, 0], [base, foot - 0.35], [base + 0.25, foot - 0.3], [base + 0.25, foot]], n, { color: WHITE, aosAlong: [0.6, 1, 0.8, 1] });
    mb.lathe('roof_terrace', [[base + 0.25, foot], [r0 * 0.95, foot]], n, {});
    for (let k = 0; k < BANDS; k++) {
      const [a, b] = [0, 1].map((i) => foot + ((gallery - foot) * (k + i)) / BANDS);
      mb.lathe('plaster', [[radius(a), a], [radius(b), b]], n, { color: k % 2 ? WHITE : BLACK, aosAlong: [k ? 1 : 0.7, 1] });
      if (lod < 2) {
        // A small window in every band, turning with the stair.
        const h = (a + b) / 2;
        const turn = k * 2.2;
        mb.within([Math.cos(turn), 0, Math.sin(turn), 0, 0, 1, 0, 0, -Math.sin(turn), 0, Math.cos(turn), 0], () => mb.box('interior_dark', -0.32, h - 0.5, radius(h) - 0.1, 0.32, h + 0.5, radius(h - 0.5) + 0.01, { faces: 'xXyYz' }));
      }
    }
    // Double gallery, published [light-list], and the lantern.
    for (const [h, r] of [[gallery, 3.1], [gallery + 2.2, 2.2]]) {
      mb.lathe('concrete', [[1.1, h - 0.35], [r, h - 0.12], [r, h + 0.1], [0.9, h + 0.1]], n, { aosAlong: [0.5, 0.8, 1, 1] });
      if (lod < 2) rail(mb, r - 0.12, h + 0.1, lod);
    }
    mb.lathe('plaster', [[1.45, gallery + 0.1], [1.45, gallery + 2.05]], n, { color: WHITE });
    mb.lathe('glass', [[1.15, gallery + 2.3], [1.15, gallery + 4.0]], Math.min(n, 12), {});
    mb.lathe('metal_painted', [[1.0, gallery + 3.98], [1.4, gallery + 4.0], [1.35, gallery + 4.15], [0.85, gallery + 4.75], [0.12, gallery + 5.0], [0.1, gallery + 5.2], [0, gallery + 5.2]], n, { color: 0xb9453a, smooth: true });
    if (lod === 0) for (const k of range(12)) {
      const a = (k / 12) * 2 * Math.PI;
      mb.tube('metal_painted', [[Math.cos(a) * 1.17, gallery + 2.3, Math.sin(a) * 1.17], [Math.cos(a) * 1.17, gallery + 4.0, Math.sin(a) * 1.17]], 0.03, 4, { color: WHITE });
    }
    if (lod < 2) {
      // The door; its jambs close the gap beside the round wall.
      const front = base - 0.03;
      mb.box('plaster', -0.87, 0, base - 0.25, 0.87, 2.52, front, { faces: 'xXy', color: WHITE });
      mb.within([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, front], () => closedDoor(mb, { half: 0.55, height: 2.2, lod: 1, leaf: 0x5a6a72, frame: WHITE }));
    }
  });

  work.solid('base', ring, y, y + foot);
  work.post('tower', cx, cz, r0, y + foot, y + HEIGHT);
  if (landmark.name) work.label(landmark.name, cx, y + 6, cz, 'landmark', { src: landmark.src });
  work.rests('outline of the base', mapped ? 'osm' : 'modelled');
  work.rests('height 25 m, black and white bands, double gallery', 'published', 'light list of 2002/2026 and OSM; the page of the lighthouse authority (2025) gives 40 m and red and white bands: unresolved');
  work.rests('width of the shaft, number of bands, base storey', 'modelled');
}

function rail(mb, r, y, lod) {
  const n = lod === 0 ? 24 : 12;
  const at = (k, h) => [Math.cos((k / n) * 2 * Math.PI) * r, y + h, Math.sin((k / n) * 2 * Math.PI) * r];
  for (const h of lod === 0 ? [0.5, 1.0] : [1.0]) mb.tube('metal_painted', range(n + 1, (k) => at(k, h)), 0.025, lod === 0 ? 4 : 3, { color: WHITE });
  for (let k = 0; k < n; k += lod === 0 ? 1 : 2) mb.tube('metal_painted', [at(k, 0), at(k, 1)], 0.02, 3, { color: WHITE });
}
