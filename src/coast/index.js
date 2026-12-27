// Entry point of the coast component. Plain ES modules: no Three.js, DOM, Node or network.

import { ShoreFrame } from './frame.js';
import { CoastTerrain } from './terrain.js';
import { Surf } from './surf.js';
import { buildFarSea, buildSea } from './sea.js';
import { buildGround } from './ground.js';
import { hasPlants, plantTile } from './planting.js';
import { SPECIES } from './trees.js';

/**
 * @param {object} coast data/world/coast.json
 * @param {{heightAt(x: number, z: number): number | null}} baseTerrain project terrain
 * @param {{seed?: number}} [opts]
 */
export function createCoast(coast, baseTerrain, opts = {}) {
  const frame = new ShoreFrame(coast);
  const terrain = new CoastTerrain(baseTerrain, frame);
  const surf = new Surf(opts);
  return {
    frame,
    /** Use this INSTEAD of the project terrain everywhere: walker, collision, streets, buildings, people. */
    terrain,
    surf,
    buildGround: (tile, lod) => buildGround(tile, { lod, terrain, level: surf.level }),
    buildSea: (tile, lod) => buildSea(tile, { lod, terrain, surf }),
    buildFarSea: () => buildFarSea(frame, surf.level),
    /** Could there be a plant in this tile? If so plantTile() needs its neighbours. */
    hasPlants: (tile, areas) => hasPlants(tile, areas, frame),
    plantTile: (key, world, planting = {}) => plantTile(key, world, { terrain, ...planting }),
    /** A tree, or something low such as grass? */
    isTree: (species) => species in SPECIES,
  };
}

export { prototypes, SPECIES } from './trees.js';
export { PLANTING, SEA, SHORE } from './params.js';
export { Surf } from './surf.js';
