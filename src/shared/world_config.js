// World-wide constants shared by the pipeline (Node), the simulation, the renderer and the testers.
// Changing anything here changes generated data, so bump WORLD.schema when semantics change.

export const WORLD = Object.freeze({
  schema: 'puri-world/1',

  // Origin of the local Transverse Mercator frame (WGS84). A fixed round-number point beside
  // Shree Jagannath Temple; it is a frame origin, not a claim about any surveyed position.
  origin: Object.freeze({ lat: 19.805, lon: 85.818 }),

  // Streaming tile edge in metres. Tile (ix, iz) covers [ix, ix+1) * tileSize in x and likewise in z.
  tileSize: 200,

  // Mean sea level on the y axis, whose zero is the street level of the town (which is flat, see LIMITS in app/about.js).
  // MODELLED: no surveyed height of Marine Drive or of the beach was found, and what is published for the railway station
  // differs (5 m in India Rail Info, 12 m in Wikipedia, "Puri railway station"; search excerpts). This value puts the dry sand 1.2 m below the road beside it, so one looks down on beach and sea.
  seaLevel: -3.6,

  // Height in metres of a walkable surface above the terrain, by surface kind.
  // Values are modelled typical dimensions, not surveyed ones.
  lift: Object.freeze({
    ground: 0,
    roadway: 0,
    beach: 0,
    water: 0,
    sidewalk: 0.15,
    median: 0.2,
    plaza: 0.05,
    platform: 0.9,
  }),

  // First-person walker. The traversal tester uses exactly these values.
  player: Object.freeze({
    radius: 0.28,
    height: 1.72,
    eyeHeight: 1.62,
    stepUp: 0.35,
    maxSlopeDeg: 45,
    walkSpeed: 1.4,
    briskSpeed: 2.2,
    runSpeed: 4.0,
    gravity: 9.81,
    // Deepest sea/tank water that can still be waded.
    maxWadeDepth: 1.0,
  }),
});

export const tileKey = (ix, iz) => `${ix}_${iz}`;

export function tileOf(x, z, tileSize = WORLD.tileSize) {
  return [Math.floor(x / tileSize), Math.floor(z / tileSize)];
}
