// The solids of one tile: typed arrays made by pack_solids.js, with a uniform grid for broad-phase lookups.
//
// All solids are vertical extrusions, so a solid is a footprint (closed rings of directed edges, or a circle) plus a
// bottom y0 and a top. Footprints keep the winding of polygon.js: the outward normal of edge direction (ux, uz) is
// (uz, -ux). Holes have the opposite winding, which makes that normal point into the hole, i.e. again out of the solid.

export const PRISM = 0; //    flat top at y1
export const CYLINDER = 1; // flat top at y1; a, b, c = centre x, centre z, radius
export const RAMP = 2; //     top is the plane a * x + b * z + c; low..y1 is its range over the footprint
export const DRAPED = 3; //   raised walkable surface (railway platform): top is a metres above the terrain
export const WATER = 4; //    water of unknown depth: stops whoever stands at bank level, cannot be stood on

/** Broad-phase cell in metres. All blocks share one lattice, so a ray can walk it. Divides the tile size. */
export const CELL = 5;

export class SolidBlock {
  /**
   * Costs the same for ten solids and for a thousand: nothing is copied or computed.
   * @param {object} packed `solids` of packSolids(). It is only read, so several worlds can use the same one.
   * @param {import('./pack_solids.js').Words} words its tags
   * @param {[number, number, number, number] | null} area minX, minZ, maxX, maxZ of the tile, null for things without a tile
   */
  constructor(packed, words, area) {
    this.count = packed.count;
    this.type = packed.type;
    this.y0 = packed.y0;
    this.y1 = packed.y1;
    this.low = packed.low;
    this.a = packed.a;
    this.b = packed.b;
    this.c = packed.c;
    this.box = packed.box; // minX, minZ, maxX, maxZ per solid
    /** Edges e0[i] .. e1[i] - 1 belong to solid i. */
    this.e0 = packed.e0;
    this.e1 = packed.e0.subarray(1);
    this.ax = packed.ax;
    this.az = packed.az;
    this.bx = packed.bx;
    this.bz = packed.bz;
    this.tag = packed.tag;
    this.words = words;
    this.area = area;

    this.minX = packed.minX;
    this.minZ = packed.minZ;
    this.maxX = packed.maxX;
    this.maxZ = packed.maxZ;
    // Cells cx0 .. cx0 + nx - 1 and cz0 .. cz0 + nz - 1 of the lattice; items[start[c]] .. items[start[c + 1] - 1] are in cell c.
    this.cx0 = packed.cx0;
    this.cz0 = packed.cz0;
    this.nx = packed.nx;
    this.nz = packed.nz;
    this.start = packed.start;
    this.items = packed.items;

    // Which query has last seen this block, and each of its solids.
    this.tick = 0;
    this.stamp = new Int32Array(this.count);
  }

  tagAt(i) {
    return this.words.at(this.tag[i]);
  }

  /** All tags, for tools and tests. */
  get tags() {
    return Array.from(this.tag, (word) => this.words.at(word));
  }

  /** Does solid i leave its own tile? Then a neighbouring tile may list the same collider. */
  straddles(i) {
    const { area, box } = this;
    if (area === null) return false;
    const k = i * 4;
    return box[k] < area[0] || box[k + 1] < area[1] || box[k + 2] > area[2] || box[k + 3] > area[3];
  }

  /** Is (x, z) inside the footprint of solid i? */
  contains(i, x, z) {
    return footprintContains(this, i, x, z);
  }
}

/** Even-odd containment in the footprint of solid i, same rule as polygon.js. `solids` is a SolidBlock or Movers. */
export function footprintContains(solids, i, x, z) {
  if (solids.type[i] === CYLINDER) {
    const dx = x - solids.a[i];
    const dz = z - solids.b[i];
    return dx * dx + dz * dz < solids.c[i] * solids.c[i];
  }
  const { ax, az, bx, bz } = solids;
  let inside = false;
  for (let e = solids.e0[i], end = solids.e1[i]; e < end; e++) {
    const za = az[e];
    const zb = bz[e];
    if (za > z !== zb > z && x < ((bx[e] - ax[e]) * (z - za)) / (zb - za) + ax[e]) inside = !inside;
  }
  return inside;
}
