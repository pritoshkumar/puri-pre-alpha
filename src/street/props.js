// Models of everything that stands in more than a few places. Each stands at the origin with its base at y = 0 and faces +z.

import { drawScenePots } from './potted_scene_trial.js';
import { drawBookstockTrial } from './bookstock_scene_trial.js';
import { MeshBuilder } from '../shared/mesh_builder.js';
import { BOAT_MODELS, BOAT_PAINT } from './boat_models.js';
import { armLamp, boxAndCoil, concretePole, feederPillar, lamp, poleTransformer, steelPole, twinTransformer } from './pole_models.js';
import { CART_MODELS } from './cart_models.js';
import { CLUTTER_MODELS } from './clutter_models.js';
import { HOME_MODELS } from './home_models.js';
import { MAT_MODELS } from './mat_models.js';
import { PLAZA_MODELS } from './plaza_models.js';
import { ROADSIDE_MODELS } from './roadside_models.js';
import { STALL_MODELS } from './stall_models.js';
import { WARE_MODELS, WARE_PAINT } from './wares_models.js';
import { LUGGAGE_MODELS } from './station_models.js';
import { BARRICADE, PAINT, SCHEMES, barricade } from './steel.js';
import { TRAIN_MODELS, TRAIN_PAINT } from './train_models.js';
import { PIECE, POST, SIGN_POST } from './vehicle_limits.js';
import { WHEEL_MODELS, WHEEL_PAINT } from './wheel_models.js';

const METAL = 'metal_painted';
const SIDES = [12, 7, 4];

/** Round sign: white with a red rim, no vehicles in either direction. */
function noVehicles(mb, y, z, r, lod) {
  const n = [20, 12, 6][lod];
  mb.within([1, 0, 0, 0, 0, 0, -1, y, 0, 1, 0, z], () => {
    // The axis of the lathe now points along +z.
    if (lod === 2) {
      mb.lathe(METAL, [[r, 0], [0, 0.001]], n, { color: PAINT.red });
      return;
    }
    mb.lathe(METAL, [[r, 0], [r, 0.012], [r * 0.8, 0.0125]], n, { color: PAINT.red });
    mb.lathe(METAL, [[r * 0.8, 0.0125], [0, 0.013]], n, { color: PAINT.white });
    mb.lathe(METAL, [[0, -0.001], [r, 0]], n, { color: PAINT.grey });
  });
}

function post(mb, lod) {
  const { r, height: h } = POST;
  const n = Math.min(8, SIDES[lod]);
  if (lod === 2) {
    mb.cylinder(METAL, 0, 0, 0, h, r, r, n, { color: PAINT.yellow });
    return;
  }
  const bands = [[0, 0.5, PAINT.yellow], [0.5, 0.62, PAINT.black], [0.62, 0.74, PAINT.yellow], [0.74, 0.86, PAINT.black], [0.86, h - 0.03, PAINT.yellow]];
  for (const [y0, y1, color] of bands) mb.lathe(METAL, [[r, y0], [r, y1]], n, { color });
  mb.lathe(METAL, [[r, h - 0.03], [r * 0.6, h - 0.006], [0, h]], n, { color: PAINT.yellow, smooth: true });
  if (lod === 0) mb.lathe(METAL, [[r * 1.7, 0], [r * 1.6, 0.03], [r, 0.035]], n, { color: PAINT.grey });
}

const both = (...draw) => (mb, lod) => draw.forEach((d) => d(mb, lod));

const DRAW = {
  street_books_stock_trial: drawBookstockTrial,
  street_pots_scene_trial: drawScenePots,
  street_lamp: lamp,
  street_pole: concretePole,
  street_pole_lamp: both(concretePole, armLamp),
  street_pole_box: both(concretePole, boxAndCoil),
  street_pole_steel: steelPole,
  street_pole_steel_lamp: both(steelPole, armLamp),
  street_pole_transformer: poleTransformer,
  street_transformer: twinTransformer,
  street_feeder_pillar: feederPillar,
  ...STALL_MODELS,
  ...CART_MODELS,
  ...CLUTTER_MODELS,
  ...HOME_MODELS,
  ...LUGGAGE_MODELS,
  ...ROADSIDE_MODELS,
  ...MAT_MODELS,
  ...WARE_MODELS,
  ...BOAT_MODELS,
  ...WHEEL_MODELS,
  ...TRAIN_MODELS,
  ...PLAZA_MODELS,
  street_barricade: (mb, lod) => barricade(mb, PIECE, lod, SCHEMES.traffic),
  street_barricade_sign(mb, lod) {
    barricade(mb, PIECE, lod, SCHEMES.traffic);
    const top = BARRICADE.height;
    if (lod < 2) mb.box(METAL, -0.02, top, -0.02, 0.02, top + 0.62, 0.02, { color: PAINT.grey, faces: 'xXzZ' });
    noVehicles(mb, top + 0.36, 0.022, 0.3, lod);
  },
  street_post: post,
  street_no_vehicles(mb, lod) {
    const { r, height: h } = SIGN_POST;
    mb.cylinder(METAL, 0, 0, 0, h, r, r, [8, 5, 3][lod], { color: PAINT.grey });
    noVehicles(mb, h - 0.34, r + 0.004, 0.3, lod);
  },
};

/** The only material that takes the colour of a copy; without an entry here all of a thing does. */
const PAINTED = {
  street_tarp_slack: 'fabric', street_tent: 'fabric', street_sheet_roof: 'metal_sheet', street_banner: 'fabric',
  street_cabin: METAL, street_cabin_shut: METAL, street_barrow: 'wood_painted', street_bicycle: 'car_paint',
  street_cart: 'wood_painted', street_cart_covered: 'fabric',
  street_mat: 'plastic',
  ...WARE_PAINT,
  ...BOAT_PAINT,
  ...WHEEL_PAINT,
  ...TRAIN_PAINT,
};

/** name -> (lod) => MeshPart[], with `painted`: see packParts() in src/stream/pack.js */
export const prototypes = Object.freeze(Object.fromEntries(Object.entries(DRAW).map(([name, draw]) => {
  const make = (lod) => {
    const mb = new MeshBuilder();
    draw(mb, lod);
    return mb.build();
  };
  return [name, Object.assign(make, { painted: PAINTED[name] })];
})));
