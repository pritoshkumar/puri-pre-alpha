// Puts the planned rows of lamps and poles into a tile, with transformers and feeder pillars.

import { boxRing, cylinder, prism } from '../shared/colliders.js';
import { hash32 } from '../shared/rng.js';
import { box } from './placing.js';
import { CABINET } from './pole_models.js';
import { MAST } from './plaza_models.js';
import { LAMP, POLE, TWIN, isFed, standPoles } from './poles.js';

/** What stands at a place of a row. */
function modelOf(pole, plot) {
  if (pole.kind !== 'pole') return `street_${pole.kind}`;
  const n = hash32('pole', pole.id);
  const { look, order, at: { x, z, yaw } } = pole;
  if (!look.steel && n % 9 === 0) {
    // A large transformer needs room for two posts.
    if (n % 27 !== 0 && !plot.conflict(box(x, z, TWIN + 0.15, 0.14, yaw), { apart: 0 })) return 'street_transformer';
    return 'street_pole_transformer';
  }
  const lit = order % 2 === 0;
  if (look.steel) return lit ? 'street_pole_steel_lamp' : 'street_pole_steel';
  return lit ? 'street_pole_lamp' : n % 5 < 2 ? 'street_pole_box' : 'street_pole';
}

/**
 * @param {{instances: any[], colliders: any[], level: (x: number, z: number) => number}} out level: height of the pavement
 * @returns {any[]} the poles as standPoles() gives them
 */
export function putPower(out, plot, plan) {
  const { level } = out;
  const stands = standPoles(plot, plan);
  for (const pole of stands) {
    const { x, z, yaw } = pole.at;
    const y = level(x, z);
    const proto = modelOf(pole, plot);
    out.instances.push({ proto, x, y, z, yaw, src: 'modelled' });
    const post = (px, pz) => out.colliders.push(cylinder(px, pz, POLE.r, y, y + POLE.height, 'prop:power_pole'));
    const { r, height } = pole.kind === 'mast' ? MAST : LAMP;
    if (pole.kind !== 'pole') out.colliders.push(cylinder(x, z, r, y, y + height, 'prop:street_lamp'));
    else if (proto === 'street_transformer') {
      for (const s of [-TWIN, TWIN]) post(x + Math.cos(yaw) * s, z - Math.sin(yaw) * s);
      plot.take(box(x, z, TWIN + 0.15, 0.14, yaw));
    } else post(x, z);
  }
  // Cabinets of the underground network beside the lamps of the streets that have it, and now and then beside a pole.
  for (const pole of stands) {
    const n = hash32('cabinet', pole.id);
    if (n % (isFed(pole.chain.segments[0]) ? 3 : 14) !== 0) continue;
    const { x, z, yaw } = pole.at;
    for (const along of [1.7, -1.7, 2.6, -2.6]) {
      const back = CABINET.halfZ - pole.r;
      const [px, pz] = [x + Math.cos(yaw) * along - Math.sin(yaw) * back, z - Math.sin(yaw) * along - Math.cos(yaw) * back];
      const o = box(px, pz, CABINET.halfX, CABINET.halfZ, yaw);
      if (plot.conflict(o, { zone: true }) || plot.slit([o])) continue;
      plot.take(o);
      const y = level(px, pz);
      out.instances.push({ proto: 'street_feeder_pillar', x: px, y, z: pz, yaw, src: 'modelled' });
      out.colliders.push(prism(boxRing(px, pz, CABINET.halfX, CABINET.halfZ, yaw), y - 0.1, y + CABINET.height, 'prop:feeder_pillar'));
      break;
    }
  }
  return stands;
}
