// Every number that is not in the map data. `src` says what kind of statement it is:
//   reported   a published figure for this coast (id in docs/references/coast_evidence.json)
//   nearby     a published figure for a neighbouring site, used because none was found for Puri
//   modelled   our assumption
// Heights in SHORE are metres above mean sea level. Where that lies on the world's y axis: WORLD.seaLevel.

import { WORLD } from '../shared/world_config.js';

export const SHORE = Object.freeze({
  // OSM draws natural=coastline at mean high water springs [OSM-MHWS], so the mapped line is NOT where the sea meets the
  // sand at mid tide. Half the mean spring range at Gopalpur, 2.39 m [TIDE-GOP], puts it at about +1.2 m. (nearby)
  highWater: 1.2,
  foreshoreSlope: 0.1, // rise per metre, 5.7 degrees. modelled; same order as the 6 degrees in [JCR-1990]
  bermHeight: 2.4, // modelled
  terraceDepth: 1.2, // modelled: the steep foreshore ends in a flatter bed at this depth
  deanA: 0.1, // m^(1/3), modelled: equilibrium profile depth = A * x^(2/3) for medium sand
  blend: 15, // m over which the beach profile gives way to the terrain model, always inside the mapped beach
  verge: 6, // m of the mapped beach beside the streets that lie as high as these, modelled
  fallbackWidth: 8, // m used for that where no beach is mapped behind the coastline
  bridge: 25, // m: holes in the mapped beach up to this wide are treated as beach relief, not as land
  reliefHeight: 0.05, // modelled wind relief of the backshore
  reliefLength: 15,
  cuspHeight: 0.1, // modelled beach cusps
  cuspLength: 28,
});

/** Sand is trodden all over where people come and keeps the ripples of the wind where nobody walks. MODELLED, like the number of people. */
export const TRODDEN = Object.freeze({
  around: [80, 1310], // Swargadwar: from most people within so many metres...
  within: 500,
  ripplesFrom: 1600, // ...to few from here on; src/ground/strand.js scatters what they leave by it
  promenade: [[-1800, 1931], [-417, 1461], [121, 1290], [776, 1065]], // Marine Drive runs along the beach
  entrances: [[1370, 874], [1483, 818], [1718, 767], [2409, 479], [2555, 402]], // mapped streets that end within 12 m of the mapped beach
  reach: 150, // m from both: no ripples...
  untouched: 330, // ...up to here, where there are as many as anywhere
  shore: [2.2, 2.8], // m above still water: people also walk along the water
  ripples: 0.6, // most share of rippled sand
});

export const SEA = Object.freeze({
  level: WORLD.seaLevel, // still water level of the scene on the world's y axis: mean sea level, as in the collision world
  waveHeight: 0.8, // m, modelled fair-weather height; the annual mean significant height off Gopalpur is 1.06 m [WAVE-GOP]
  period: 8, // s, modelled; 8 s is the lower end of the swell periods reported off Paradip [WAVE-PAR]
  breakerIndex: 0.78, // wave height / depth at which waves break: textbook value
  swashLow: -0.12, // m around the still water level reached by the moving water edge, modelled
  swashHigh: 0.5,
  nearLimit: 150, // m offshore: detailed, moving water inside, static sea sheet outside
  horizon: 9000,
});

export const PLANTING = Object.freeze({
  spacing: 3.2, // m between trunks, modelled
  forestShare: 0.62, // share of the 4 m lattice that carries a tree in mapped woodland, modelled (gaps after cyclone Fani)
  infillShare: 0.02, // same for open ground near the coast; only used when modelled planting is switched on
  infillBand: 400, // m from the coastline
  duneRoadGap: 30, // m that dune plants keep from streets, paths and buildings, modelled (trampling)
  motorHeadroom: 4.6, // m of clear height under a crown that reaches over a carriageway, modelled
  footHeadroom: 2.2,
  trunkToRoad: 1.2,
  trunkToFoot: 0.9,
  trunkToBarrier: 0.6,
  trunkToWater: 1.5,
});
