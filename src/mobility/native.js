// The only file that knows where the native project lives. When these sources move to <root>/src/mobility/, change
// the two prefixes below to '../shared/' and '../core/'; nothing else refers to native paths.

export { WORLD } from '../shared/world_config.js';
export { closestOnLine, lineLength, pointInPolygon } from '../shared/polygon.js';
export { boxRing, prism } from '../shared/colliders.js';
export { NearField } from '../core/near_field.js';
