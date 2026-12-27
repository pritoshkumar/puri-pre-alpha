// Dimensions used by the landmark models, in metres, each with where it comes from.
//
// [key] refers to the source list in docs/references/landmarks.md, which also records disagreements and assumptions.
//   published  stated by the cited source (feet and inches converted)
//   derived    measured by us in freely licensed photographs or on the 1910 survey plan; tolerances are in the document
//   modelled   our assumption
//
// "Above the road" means above the public ground outside the Lion Gate.

const FT = 0.3048;
export const feet = (ft, inches = 0) => (ft + inches / 12) * FT;

export const JAGANNATH = Object.freeze({
  // Main tower. published [district], [tourism]: 65 m. [thesis-vimana]: 214 ft 8 in from road level, 80 ft square.
  towerTop: feet(214, 8),
  towerSide: feet(80),
  plinth: feet(5, 2),
  // published [thesis-vimana]: Nila Chakra 11 ft 8 in high, 36 ft round; ten storeys on the corner projections
  chakraHeight: feet(11, 8),
  chakraRadius: feet(36) / (2 * Math.PI),
  bhumis: 10,
  // derived from a photograph with a solved camera, scaled to the published height (+/- 0.8 m), above the road
  kalashaTop: 61.87,
  kalashaBase: 56.5,
  khapuriBase: 54.8,
  amalakaBase: 50.3,
  amalakaRadius: 7.4,
  gandiTop: 47.8,
  gandiTopSide: 17.2,
  gandiSideAt38: 19.9,
  // modelled: top of the vertical wall (bada)
  badaTop: 21.4,

  // Heights of the three halls above the road. Eave, last tier, tip, radius of the bell and width of the crown stone as a share of it
  // are derived from an aerial and three ground photographs (heights +/- 1.3 m, radii +/- 0.3 m); the published heights fit the top
  // of the domes, that of the offering hall only if it is counted from the inner court.
  // Porch hall (jagamohana). published [thesis-jagamohana]: 80 ft square, about 120 ft from road level, 7 + 6 roof tiers
  jagamohana: Object.freeze({ side: feet(80), dome: feet(120), plinth: feet(6, 3), tiers: Object.freeze([7, 6]), eave: 18.6, roof: 31.6, top: 41.2, topShare: 0.44, radius: 5.6, cushion: 0.7 }),
  // Dance hall (natamandapa). published [thesis-nata]: 80 ft square, flat roof with battlements, about 60 ft from road level
  nata: Object.freeze({ side: feet(80), eave: 13.9, top: feet(60) }),
  // Offering hall (bhogamandapa). published [thesis-bhoga]: 58 x 56 ft, about 75 ft "from the road level", 6 + 4 + 3 tiers
  bhoga: Object.freeze({ alongAxis: feet(58), across: feet(56), dome: feet(75), plinth: feet(7, 6), tiers: Object.freeze([6, 4, 3]), eave: 12.2, roof: 25.7, top: 32.2, topShare: 0.39, radius: 3.4, cushion: 0.55 }),
  // published [thesis-vimana]: the group is 310 ft long and 80 ft wide, all halls on one axis
  groupLength: feet(310),
  // published in an excerpt only [excerpt-platform]: the inner court lies about 20 ft above the road
  innerGround: feet(20),
});

const steps = Object.freeze({
  // Baisi Pahacha. published [steps-puriwaves], [steps-shreekhetra]: 22 steps, the middle 15 are 5 ft 10 1/2 in to 6 ft 3 in
  // deep and rise 6 to 7 in, the other 7 are smaller
  count: 22,
  broad: 15,
  broadGoing: feet(5, 10.5),
  rise: feet(0, 6.5),
  // modelled: which of the small steps are below the broad ones, and how deep they are
  smallBelow: 4,
  smallAbove: 3,
  smallGoing: 0.35,
  // derived from the 1910 plan: 15.6 m wide
  halfWidth: 7.6,
});

const passageFloor = 0.35; // modelled: a step of 20 cm and one of 15 cm up from the plaza

export const PRECINCT = Object.freeze({
  // Outer wall, Meghanada Pacheri. published [thesis-walls]: 665 x 640 ft, 20 to 24 ft high, battlements
  outer: Object.freeze([feet(665), feet(640)]),
  wallLow: feet(20), // walk on top of the wall, behind the parapet
  wallHigh: feet(24), // tips of the battlements; two solved photographs give 7.7 +/- 0.25 m
  merlon: 0.85, // height of the battlements alone. derived: 0.70 to 0.83 m on a photograph, against the courses of the wall
  parapet: 0.42, // modelled: thickness of the parapet that carries them
  wallThickness: feet(6), // published in an excerpt only [excerpt-wall]; the 1910 plan shows about 2 m
  limewashFrom: 5.5, // derived: lower edge of the limewashed band 6.5 m, scaled to the published wall height
  // Inner wall, Kurma Bedha. published [thesis-walls]: 420 x 315 ft, battlements. No source gives its height; derived from the
  // solved aerial photograph: 12.0 +/- 1.0 m above the road.
  inner: Object.freeze([feet(420), feet(315)]),
  innerThickness: 4.9, // derived from the two mapped outlines of this wall
  innerWallRise: 7.2, // above the outer court, to the foot of the battlements
  innerMerlon: 0.85,
  steps,
  passageFloor,
  /** The open court between the walls, above the road. modelled: gate floor plus the 22 steps. */
  courtLevel: passageFloor + steps.count * steps.rise,
});

/**
 * Gatehouses. Outline mapped; heights, tiers and widths of the roofs derived from two solved photographs of the east gate
 * (+/- 0.5 m), above the road.
 */
export const GATE = Object.freeze({
  eave: 8.4,
  roof: 14.9, // last tier of the main roof, still 5.7 m wide
  roofTopHalf: 2.83,
  tiers: Object.freeze([7, 5]),
  amalakaRadius: 2.75,
  top: 20.0,
  porchRoof: 11.6,
  porchTopHalf: 1.16, // so that the five slabs are 1, 0.87, 0.74, 0.61 and 0.48 times as wide as the lowest; measured 1, 0.86, 0.72, 0.59, 0.48
  porchTiers: Object.freeze([5]),
  porchAmalakaRadius: 1.07,
  porchTop: 13.7,
  // Doorway: derived 2.6 +/- 0.5 m (photographs) and 3.1 m (1910 plan); height 4.3 m above the plaza (photographs)
  passageHalf: 1.5,
  doorTop: 4.3,
  soffit: 4.65, // modelled: ceiling behind the door
  // used only where no outline is mapped: mean of the four mapped gatehouses
  fallback: Object.freeze({ halfLength: 9.0, halfWidth: 6.1, porchHalf: 3.3, bodyHalf: 5.9 }),
});

/** Aruna Stambha. published [thesis-pillar]: sixteen-sided chlorite shaft; 33 ft 8 in with plinth and capital. */
export const PILLAR = Object.freeze({
  plinthSide: feet(7, 9),
  plinth: feet(6),
  shaft: feet(25, 2),
  shaftRadius: feet(1),
  capital: feet(2.5),
  sides: 16,
  // derived: 9.4 +/- 0.9 m (two photographs), 10.8 m (1910 plan). OSM's point lies 23 m away, Wikipedia says 6.1 m.
  fromGate: 9.4,
});

/**
 * The two single-storey buildings against the outer wall beside the Lion Gate. derived from two photographs with solved cameras,
 * [photographs] P4 of 26 March 2024 and P3 of 25 September 2026: position about +/- 0.5 m. Outline of the plinth in the frame of
 * the gatehouse (x to the right for a visitor in front, z towards him); how far they reach back, their rear and roof are modelled.
 */
export const FORECOURT = Object.freeze({
  houses: Object.freeze([
    { id: 'forecourt-north', from: 8.35, to: 18.75, front: 12.95 },
    { id: 'forecourt-south', from: -12.85, to: -6.95, front: 14.05 },
  ]),
  plinth: 0.15, // m by which the plinth stands out from the walls. modelled
  eave: 5.12, // edge of the eaves above the road, 35 cm in front of the walls
  roof: 5.6, // foot of the battlements
  top: 6.05, // tips of the battlements
});

/** Gundicha Temple. published [thesis-gundicha] unless noted; heights above the road. */
export const GUNDICHA = Object.freeze({
  // Compound wall 432 x 321 ft, 20 ft high, 5 ft 2 in thick. The mapped outline is larger (149 x 147 m) and is used as mapped.
  wall: Object.freeze([feet(432), feet(321)]),
  wallHeight: feet(20),
  wallThickness: feet(5, 2),
  innerWall: feet(18),
  // Main group facing east, from the sanctum to the front: across x along the axis, height, roof tiers
  row: Object.freeze([
    { form: 'pidha', across: feet(55), along: feet(46), height: feet(75), stacks: [5, 4, 3] }, // number of tiers modelled
    { form: 'pidha', across: feet(48), along: feet(48), height: feet(35), stacks: [4] },
    { form: 'pidha', across: feet(48), along: feet(44), height: feet(30), stacks: [3] },
    { form: 'pidha', across: feet(58, 9), along: feet(26), height: feet(28), stacks: [3] }, // number of tiers modelled
  ]),
  gateTop: feet(40), // outer gateways about 40 ft above Bada Danda
  // derived from two photographs of the west gate, scaled to its published height: eave 9.2 m wide at 6.4 m, door 2.7 x 4.2 m, stacks of
  // four, three and two slabs, the uppermost half as wide as the eave, a bell 4.5 m wide
  gate: Object.freeze({ halfWidth: 4.2, halfDepth: 4.1, eave: 6.4, roof: 9.3, doorHalf: 1.35, doorHeight: 4.2, tiers: Object.freeze([4, 3, 2]), topShare: 0.52, radius: 2.25 }),
  /** Traced roofs that are recognised by their place; all others are plain outbuildings. */
  roofs: Object.freeze({
    group: 'overture/20b82cb0-49c6-4dfe-b4f8-a97cc62b7f33',
    westGate: 'overture/8c26c3d1-2527-4b5c-9fd7-f556df4e4150',
    eastGate: 'overture/4c6394f6-a8f9-4a99-8e04-968eed5ef9a4',
    gallery: 'overture/8ad7809c-4c6d-42f8-9385-4c82fc41e765',
  }),
});

/** Places on the 1910 survey plan (Burgess and Mukerji, public domain) as shares of the outer or the inner wall. */
const share = (x0, x1, y0, y1) => (x, y) => Object.freeze([(x - x0) / (x1 - x0), (y - y0) / (y1 - y0)]);
const onOuter = share(108, 955, 40, 855);
const onInner = share(202, 763, 237, 640);
const box = (on, x0, y0, x1, y1) => Object.freeze([on(x0, y0), on(x1, y0), on(x1, y1), on(x0, y1)]);

export const PLAN = Object.freeze({
  // shares of the outer wall, west to east and north to south
  gates: Object.freeze({ east: onOuter(955, 453), north: onOuter(598, 40), west: onOuter(108, 428), south: onOuter(536, 855) }),
  inner: box(onOuter, 202, 237, 763, 640),
  kitchen: box(onOuter, 745, 707, 938, 830),
  bathingPlatform: box(onOuter, 861, 172, 930, 245),
  // flights inside the gates: distance of the foot from the wall line, length, half width (metres)
  flights: Object.freeze({
    north: Object.freeze({ foot: 19.6, run: 17.7, halfWidth: 5.65 }),
    south: Object.freeze({ landing: 5, run: 14.4, halfWidth: 5.65 }),
  }),
  // shares of the inner wall
  southInnerGate: onInner(568, 640),
  vimana: onInner(364, 447),
  jagamohana: onInner(467, 447),
  nata: onInner(566, 447),
  bhoga: onInner(658, 447),
});
