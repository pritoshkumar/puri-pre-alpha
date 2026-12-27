// What stands in the north-east of the outer court: the sheds of the Ananda Bazaar and the bathing platform (Snana Vedi).
// Outsides only: the sheds are shut, the platform cannot be climbed, no ceremony is shown.

import { buildServingPilot } from './bazaar_serving.js';
import { signedArea, withWinding } from '../shared/polygon.js';
import { courtPlan } from './court_plan.js';
import { feet } from './facts.js';
import { axisTowards, faceOf, Frame, isRing, moulded, rect, skin } from './geom.js';
import { closedDoor, LIME } from './ornament.js';
import { precinctLevels } from './precinct.js';
import { limeWear } from './wear.js';

const ROOFS = Object.freeze([0xa9402f, 0xb5523a, 0xd6d3cb, 0xa9402f]);

export function buildBazaar(work) {
  const { lod, mb } = work;
  const plan = courtPlan((id) => work.find(id));
  const y = precinctLevels(work, plan).court;
  const [wall, ridge] = [2.9, 4.3];
  plan.sheds.forEach(({ frame, halfX, halfZ }, i) => {
    mb.within(frame.matrix(y), () => {
      mb.walls('plaster_stained', rect(halfX, halfZ), 0, wall, { color: 0xd9ceb8, aoBottom: 0.6 });
      const [ex, ez] = [halfX + 0.5, halfZ + 0.7];
      const roof = { color: ROOFS[i % ROOFS.length] };
      const drop = wall - 0.12;
      for (const s of [1, -1]) mb.quad('metal_sheet', [-s * ex, drop, s * ez], [s * ex, drop, s * ez], [s * ex, ridge, 0], [-s * ex, ridge, 0], roof);
      for (const s of [1, -1]) {
        // Gable above the end wall, and the underside of the eaves.
        const gable = [[s * halfX, wall, s * halfZ], [s * halfX, wall, -s * halfZ], [s * halfX, ridge - 0.12, 0]];
        mb.face('plaster_stained', gable, { color: 0xd9ceb8 });
        mb.quad('metal_sheet', [s * ex, drop, s * ez], [-s * ex, drop, s * ez], [-s * ex, ridge, 0], [s * ex, ridge, 0], { ...roof, ao: 0.4 });
      }
      if (lod === 2) return;
      // Closed shutters along both long sides.
      const bays = Math.floor((2 * halfX - 0.6) / 2.6);
      for (let k = 0; k < bays; k++) {
        const x = (k - (bays - 1) / 2) * 2.6;
        for (const s of [1, -1]) {
          const z = s * (halfZ + 0.012);
          mb.quad('shutter', [x - s * 1.05, 0.12, z], [x + s * 1.05, 0.12, z], [x + s * 1.05, 2.35, z], [x - s * 1.05, 2.35, z], { color: [0x8a9a8f, 0x9aa3a8, 0xb09a78][(k + i) % 3], ao: 0.85 });
        }
      }
    });
    work.solid('shed', rect(halfX, halfZ), y, y + ridge, frame);
  });
  // One modelled open exterior display; shutters and all interior access remain unchanged.
  buildServingPilot(work,plan,y);
  const { frame } = plan.sheds[0];
  const [lx, lz] = frame.out([0, -6]);
  work.label(work.landmark.name ?? { en: 'Ananda Bazaar' }, lx, y + 3, lz, 'place', { src: work.landmark.src });
  work.rests('place of the market', isRing(work.landmark.rings?.[0]) ? 'osm' : 'published', 'open market ground in the north-east of the court');
  work.rests('sheds: number, place, size', 'modelled', 'red-roofed sheds stand there on an aerial photograph of 2020');
}

const PLATFORM_TOP = feet(30); // published [iskcon]: about 30 feet high from the ground; read as above the road

export function buildBathingPlatform(work) {
  const { lod, mb } = work;
  const plan = courtPlan((id) => work.find(id));
  const level = precinctLevels(work, plan);
  const { ring: outline, src } = platformRing(work, plan);
  const top = level.road + PLATFORM_TOP;
  const profile = lod === 0
    ? [[0.2, 0, 0.6, 0.7], [0.2, 0.4], [0.05, 0.5, 0.7, 0.4], [0.05, 0.62, 0.7], [0.15, 0.72], [0.15, 0.95], [0, 1.05, 0.7, 0.3], [0, top - level.court - 0.6, 1, 0.6], [0.1, top - level.court - 0.52, 0.7, 0.5], [0.1, top - level.court - 0.34, 1, 0.4], [0.22, top - level.court - 0.2, 0.7, 0.4], [0.22, top - level.court, 1, 0.5]]
    : [[0.15, 0, 0.6], [0.15, 0.8], [0, 1, 0.8], [0, top - level.court - 0.4], [0.2, top - level.court]];
  const levels = moulded(outline, profile, { y: level.court });
  skin(mb, LIME.material, levels, { color: LIME.old, wear: limeWear('bathing-platform', { column: lod === 0 ? 1.8 : Infinity }) });
  mb.cap('stone_paving', [levels.at(-1).ring], top, {});
  work.solid('platform', outline, level.court, top);

  // A parapet around the open top. No roof stands on it on an aerial photograph of 2020.
  const axis = axisTowards(outline, [0, 1]);
  const middle = outline.reduce(([a, b], p) => [a + p[0] / outline.length, b + p[1] / outline.length], [0, 0]);
  const frame = new Frame(middle[0], middle[1], ...axis); // +z towards the south
  const local = outline.map((p) => frame.in(p));
  const [hx, hz] = [Math.min(...local.map(([x]) => Math.abs(x))), Math.min(...local.map(([, z]) => Math.abs(z)))];
  mb.within(frame.matrix(top), () => {
    const parapet = moulded(rect(hx, hz), lod === 0 ? [[0, 0, 0.7, 0.4], [0, 0.55, 1, 0.8], [0.06, 0.62, 0.8, 0.6], [0.06, 0.95, 1, 0.5]] : [[0, 0, 0.7], [0.06, 0.95]]);
    const inside = rect(hx - 0.22, hz - 0.22).reverse();
    skin(mb, LIME.material, parapet, { color: LIME.color, wear: limeWear('bathing-parapet', { column: lod === 0 ? 1.4 : Infinity, patchy: true }) });
    mb.cap(LIME.material, [parapet.at(-1).ring, inside], 0.95, { color: LIME.old });
    mb.walls(LIME.material, inside, 0, 0.95, { color: LIME.old, aoBottom: 0.6 });
  });
  // The stair, closed, at the southern end (1910 plan).
  if (lod < 2) mb.within(faceOf(outline, axis).at(0, 0.17).matrix(level.court), () => closedDoor(mb, { half: 0.8, height: 2.2, lod }));

  work.label(work.landmark.name ?? { en: 'Snana Vedi' }, middle[0], top + 4, middle[1], 'place', { src: work.landmark.src });
  work.rests('platform, outline', src);
  work.rests('platform, height 9.1 m above the road', 'published', 'read as measured from the road');
  work.rests('mouldings, parapet, closed stair door', 'modelled');
}

function platformRing(work, plan) {
  const ring = work.landmark.rings?.[0];
  if (isRing(ring) && Math.abs(signedArea(ring)) > 20) return { ring: withWinding(ring), src: work.landmark.src };
  return { ring: withWinding(plan.bathingPlatform), src: 'derived' };
}
