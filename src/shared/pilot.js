// The visual pilots: one stretch of one street, one stone surface and the bicycles the player may borrow, shown with new surfaces
// and a new model so that they can be compared with the old ones. Whoever opens the page chooses in its address:
//
//   (nothing)         both pilots
//   ?pilot=surface    only the street and the stone
//   ?pilot=bicycle    only the bicycle
//   ?pilot=off        neither: everything as it was before
//
// Only what is drawn differs. Colliders, ways, rules and the simulation do not know of it.

/** @param {string} [search] of the address of the page or of a helper */
export function pilotOf(search = '') {
  const asked = new URLSearchParams(search).get('pilot');
  return Object.freeze({ surface: asked !== 'off' && asked !== 'bicycle', bicycle: asked !== 'off' && asked !== 'surface' });
}
