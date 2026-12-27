// Numbers and lists that src/plots works with. Everything that stands on plots is MODELLED: no source says where a wall, a
// gate, a tree or a pump stands in Puri. What the sizes rest on is in docs/references/plots.md.

/** Metres unless said otherwise. */
export const RULES = Object.freeze({
  /** Lattice on which open ground is divided, the same for the whole town. */
  lattice: 1,
  /** Free on both sides of a walking line that is not the middle of a street, up to the middle of a wall. */
  walk: 1.4,
  /** Free ground beside a carriageway or its sidewalk up to the middle of a front wall, from and to, by class of street. */
  verge: Object.freeze({
    trunk: [2.7, 3.1], primary: [2.7, 3.1], secondary: [2.4, 2.8], tertiary: [2.4, 2.8],
    unclassified: [1.6, 2], residential: [1.45, 1.8], living_street: [1.45, 1.7], service: [1.45, 1.8],
    pedestrian: [1.2, 1.4], footway: [0.9, 1.1],
  }),
  /** Grand Road: beyond the edge of a carriageway on the side of the other one, which is all street. */
  median: 10,
  /** The same on the side of the temple, whose forecourt stays open. */
  forecourt: 19,
  /** Least depth of a front yard, from the front wall of the plot to the lowest step of the house. */
  yard: 2.3,
  /** Shops keep the ground in front of them open up to this far from the verge. */
  shopfront: 9,
  /** On Grand Road all houses do that, up to this far behind the line of the first row. */
  row: 10,
  /** Side and back walls stop this far from a house: beside it the house itself is the border. */
  beside: 0.9,
  /**
   * Room around steps and platforms, in which no wall runs: a person passes there. Otherwise somebody who steps down from a
   * verandah, which is higher than he can climb, may stand in a yard without a way out.
   */
  steps: 1,
  /** Free ground around landmarks that src/landmarks furnishes, beyond the room Common gives them. */
  keep: 0.62,
  /** Free on both sides of the limit of the walkable town, where src/street puts a fence. */
  limit: 3,
  /** The same around single things that src/landmarks puts on open ground. */
  obstacle: 0.9,
  /** Between a pole of the street and whatever is solid here: a person gets through. */
  pole: 0.63,
  /** Mean width of vacant plots along streets, and of the walled gardens in the gaps of Grand Road. */
  plot: 15,
  garden: 36,
  /** At the corner of a side street the garden reaches at least this far back. */
  flank: 13,
  /** Walls of vacant plots, if they are at least so long: share of those with a gate. */
  gate: Object.freeze({ from: 7, share: 0.65 }),
  /** Up to here from a street plots are laid out where no house stands; deeper land is fields and commons. */
  plotted: 27,
});

/** Public ground that stays open though no surface is mapped there; metres. */
export const COMMONS = Object.freeze({
  /** In front of the station, and beside its forecourt. */
  station: Object.freeze({ ahead: 128, beside: 30 }),
  /** Around the gate of Gundicha temple, and along its wall. */
  gate: 48, precinct: 14,
  /** Banks of tanks. */
  tank: 12,
  /** Junctions of at least two streets of this width, and the room beyond their corners. */
  junction: Object.freeze({ from: 9, room: 5 }),
  /** Corners of narrower streets with an old tree: share of the junctions, reach from their middle, metres between two of them. */
  corner: Object.freeze({ share: 0.3, reach: 15, apart: 90 }),
});

/** Where nothing of this folder stands, and what it never makes. */
export const EXCLUDED = Object.freeze({
  /** Kinds of mapped ground. */
  paved: Object.freeze(['roadway', 'sidewalk', 'median', 'plaza', 'platform', 'rail']),
  wet: Object.freeze(['water', 'beach']),
  /** Others furnish these, or they stay open. */
  areas: Object.freeze(['the temple and the corridor around it', 'ground closed to vehicles', 'Grand Road between its rows of houses', 'landmarks and what src/landmarks puts around them', 'walking lines', 'the limit of the walkable town']),
  never: Object.freeze(['houses', 'names, words and numbers', 'persons', 'religious images']),
});
export const PAVED = new Set(EXCLUDED.paved);
export const WET = new Set(EXCLUDED.wet);

/**
 * Gardens in the gaps of Grand Road, behind their walls: rows by the distance of the stems from the wall.
 * `every` metres along the street, `loose` and `wave`: how far places leave the middle of their stretch and of their row.
 * Every second place takes one of the dense crowns that close the view, the places between them take `kinds`; in the next row
 * it is the other way round. Where there is no room for a second row, all places of the first one are dense.
 */
export const GARDEN = Object.freeze({
  dense: [['neem', 36], ['mango', 38], ['jackfruit', 18]],
  rows: Object.freeze([
    { deep: 3.1, every: 7, loose: 0.2, wave: 0.6, stretch: 1.12, kinds: [['drumstick', 12], ['jackfruit', 16], ['banana', 20], ['coconut', 38], ['neem', 10], ['papaya', 4]] },
    { deep: 9.6, every: 7.8, loose: 0.22, wave: 1.2, stretch: 1.18, kinds: [['coconut', 62], ['jackfruit', 14], ['banana', 8], ['drumstick', 5]] },
    { deep: 16.5, every: 11.5, loose: 0.3, wave: 1.6, stretch: 1.12, kinds: [['coconut', 60], ['neem', 16], ['mango', 14]] },
  ]),
  /** Tall shrubs between the stems of the first row fill the view between the top of the wall and the crowns. */
  shrubs: Object.freeze({ deep: 1.7, every: 3.5, share: 0.62, kinds: [['kaniara', 62], ['banana', 16], ['hibiscus', 10], ['papaya', 6]] }),
  /** An old tree in the second row, once in so many places. */
  old: Object.freeze({ row: 1, every: 14, kinds: [['peepal', 6], ['banyan', 4], ['neem', 1]] }),
});

export const PLANTING = Object.freeze({
  /** Trees in a tile, at every level. */
  limit: 60,
  /** Squares of the town in which one tree may stand, metres. */
  cell: 5.5,
  /** Stems stand at least this share of the sum of their crowns apart. */
  apart: 0.52,
  /** Groups of trees some `size` metres wide, in which crowns run into each other; least share of trees between them. */
  grove: Object.freeze({ size: 27, least: 0.22, apart: 0.36 }),
  /**
   * Coconut palms stand together in some parts and are rare in others, `size` metres wide; within so many metres of a street
   * there are fewer. In a tile that is full a palm is worth as much as a tree that is `over` metres nearer to the street.
   */
  palms: Object.freeze({ size: 48, many: 2.6, few: 0.45, street: [6, 0.4], over: 9 }),
  /** Dust on leaves up to so many metres from a street; how much of red, green and blue it takes away. */
  dust: Object.freeze({ reach: 13, much: [0, 0.07, 0.04] }),
  /** Free ground around the stem up to the walls of houses. */
  least: Object.freeze({ neem: 2.6, mango: 2.6, jackfruit: 1.9, peepal: 4, banyan: 4.6, ashoka: 1, drumstick: 1.5, papaya: 1, banana: 1.3, coconut: 1.1, kaniara: 1.2, hibiscus: 0.8 }),
  /** Lowest leaves over a way on which people pass, and over a road on which lorries and buses drive. */
  passer: 2.35, lorry: 4.6,
  /** Share of the squares in which a tree stands, by whose ground it is; plots differ a lot. */
  share: Object.freeze({ yard: 0.2, vacant: 0.25, field: 0.095 }),
  most: 0.62,
  /**
   * Public ground: share of the squares, in a belt along the streets and beyond it. The middle of a forecourt is for
   * vehicles and people. `apart`: metres between two trees there; `belt`: metres from the reserve of the street.
   */
  public: Object.freeze({ station: [0.34, 0.012], gate: [0.3, 0.02], tank: [0.42, 0.34], junction: [0.16, 0.05], corner: [1, 1] }),
  belt: Object.freeze([2.6, 7]),
  distance: 11,
  /** Benches: one beside so many of the trees with a kerb. */
  benches: 0.34,
  kinds: Object.freeze({
    yard: [['coconut', 37], ['mango', 14], ['kaniara', 9], ['neem', 11], ['drumstick', 9], ['banana', 13], ['papaya', 9], ['jackfruit', 7], ['ashoka', 2]],
    dense: [['coconut', 42], ['drumstick', 12], ['banana', 14], ['papaya', 14], ['neem', 9], ['mango', 7]],
    vacant: [['coconut', 24], ['neem', 22], ['kaniara', 5], ['banana', 16], ['mango', 13], ['drumstick', 9], ['papaya', 6], ['jackfruit', 6]],
    field: [['coconut', 52], ['mango', 14], ['neem', 16], ['jackfruit', 5], ['banana', 7]],
    bank: [['coconut', 40], ['neem', 24], ['mango', 14], ['peepal', 8], ['banyan', 5]],
    square: [['neem', 46], ['mango', 16], ['peepal', 18], ['banyan', 5], ['jackfruit', 6]],
    corner: [['peepal', 46], ['banyan', 26], ['neem', 28]],
  }),
  /** One climbing bougainvillea for so many metres of wall, and the share of these that are there. */
  climbers: Object.freeze({ grand: 17, lane: 15, share: 0.4 }),
  low: Object.freeze({
    cell: 4.4,
    /** On vacant ground and in fields scrub grows in patches; these are shares where it is neither thin nor thick. */
    share: Object.freeze({ yard: 0.1, vacant: 0.3, field: 0.24 }),
    kinds: Object.freeze({
      yard: [['hibiscus', 40], ['bush', 14], ['weeds', 24], ['grass', 12]],
      vacant: [['bush', 34], ['arakha', 16], ['grass', 28], ['weeds', 20]],
      field: [['bush', 36], ['arakha', 14], ['grass', 46]],
    }),
  }),
  foot: Object.freeze({ every: 5.5, share: 0.3 }),
});

/** What stands in yards and on vacant plots. ASSUMED, like all shares here. */
export const YARDS = Object.freeze({
  /** Shares of the houses that have such a thing, if there is room for it, by style. */
  share: Object.freeze({
    sahi_house: Object.freeze({ path: 0.3, tulsi: 0.5, washing: 0.4, pump: 0.18, tank: 0.07, shed: 0.24, firewood: 0.3, cycle: 0.32, pots: 0.35, cot: 0.14, bricks: 0.08, sand: 0.05 }),
    rcc_house: Object.freeze({ path: 0.62, tulsi: 0.34, washing: 0.32, pump: 0.08, tank: 0.16, shed: 0.13, firewood: 0.06, cycle: 0.32, pots: 0.45, cot: 0.05, bricks: 0.08, sand: 0.06 }),
    shed: Object.freeze({ washing: 0.2, pump: 0.12, firewood: 0.4, shed: 0.12, tulsi: 0.2, cycle: 0.2, bricks: 0.08 }),
    other: Object.freeze({ path: 0.55, tulsi: 0.15, washing: 0.14, pump: 0.06, tank: 0.22, shed: 0.12, cycle: 0.14, pots: 0.4, bricks: 0.05, sand: 0.04 }),
  }),
  /** Metres that a person has between two things; longest path from a gate to a door. */
  gap: 0.75, path: 15,
  /** Shares of vacant plots along streets. */
  vacant: Object.freeze({ site: 0.13, rubble: 0.24, bricks: 0.13, sand: 0.07 }),
});

/** The far piece of a tile, seen from more than some 240 m. */
export const FAR = Object.freeze({
  /** Triangles for all walls of a tile. */
  triangles: 1500,
  /** Lower walls and shorter stretches are left out; lines are straightened by as much as `tolerance`. Metres. */
  least: 1, short: 1.5, tolerance: 0.45,
  /** Mean height of fences of sheet metal. */
  sheet: 1.8,
  material: 'plaster',
});

/** A quarter of a tile: triangles of all its walls and low things at the levels 0 and 1. */
export const QUARTER = Object.freeze({
  triangles: [25000, 6000],
  /** Detailed shapes up to so many metres from a street; lines of walls are straightened by as much at level 1. */
  fine: 9, straight: 0.18,
  /** At level 1 only what is at least so high, and in yards beyond `near` metres from a street only what looks over the walls. */
  low: 0.9, over: 2.2, near: 9,
});

/** Weather on walls: shares of the straight pieces of wall along streets that carry a mark. ASSUMED. */
export const WEAR = Object.freeze({
  /** Streaks per metre of a wall that is worn by half; metres between the corners of the damp line. */
  streaks: 0.95, step: 1.5,
  share: Object.freeze({ covered: 0.3, fallen: 0.3, paper: Object.freeze({ grand: 0.3, old: 0.22, lane: 0.09 }) }),
  /** Faded paper, and what is left of the colours on it. */
  paper: [[0xe6e0d0, 5], [0xd8cfae, 2], [0xd9c6ba, 1], [0xbccad0, 1], [0xd6bf72, 0.8]],
  print: [0x9aabb4, 0xb48a80, 0xc4ab62, 0x8c9d88, 0x7f8894, 0xc7a58c],
});
