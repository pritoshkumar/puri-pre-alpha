// The only file that knows where the project's shared foundation lives. When this folder moves to src/coast/ in the main
// tree, change the paths here to '../shared/...' and nothing else.

export { cylinder } from '../shared/colliders.js';
export { MeshBuilder, meshStats, translation } from '../shared/mesh_builder.js';
export { closestOnSegment, pointInPolygon } from '../shared/polygon.js';
export { hash32, Rng } from '../shared/rng.js';
export { triangulate } from '../shared/triangulate.js';
export { MATERIAL_KEYS } from '../shared/material_keys.js';
export { tileKey, WORLD } from '../shared/world_config.js';
