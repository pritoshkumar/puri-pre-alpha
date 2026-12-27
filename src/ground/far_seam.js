// Far level of detail only: listed 25 m world cells in which the single far facet leaves a carriageway well below the walkable
// terrain. Each is cut into SPLIT x SPLIT facets sampled from that same terrain. Render only: no collider, no height function,
// no surface polygon changes. A side shared with an unlisted cell keeps the straight edge of the far facet, so no crack opens,
// in this tile or the next. Everywhere outside the listed cells the original arithmetic is used.
//
// The list is derived from the terrain and the mapped roadway polygons alone (qa/extent.mjs, qa/close_cells.mjs): every connected group of cells in
// which the far facet misses a roadway point by more than 6 cm and which either holds one of the 64 failing centre-line samples
// of the exact903 map audit or carries Marine Drive; then the neighbours whose straight side would still drag such a road down.
// It is tied to the coast data and SHORE parameters of exact907.
// Added by hand (P28R1, after P36): 16_48 and -56_72, where road-coloured earth beside a mapped beach edge stayed sunk against
// the pinned side of a listed cell. The scripts above look at roadway polygons only and do not produce these two.

export const FAR_STEP = 25;
export const SPLIT = 8;
export const FAR_SEAM_CELLS = Object.freeze([
  '-73_77', '-72_77', '-71_77', '-70_76', '-69_76', '-68_76', '-67_75', '-66_75',
  '-65_75', '-64_74', '-63_74', '-62_74', '-61_73', '-60_73', '-59_73', '-58_72',
  '-57_72', '-56_72', '-55_71', '-54_71', '-52_70', '-51_70', '-49_69', '-48_69', '-46_68',
  '-45_68', '-43_67', '-41_66', '-40_66', '-38_65', '-37_65', '-35_64', '-34_64',
  '-32_63', '-31_63', '-29_62', '-28_62', '-26_61', '-25_61', '-23_60', '-22_60',
  '-21_59', '-21_60', '-20_59', '-19_59', '-18_59', '-17_58', '-16_58', '-15_58',
  '-14_57', '-13_57', '-12_57', '-11_57', '-10_56', '-9_56', '-8_56', '-7_55',
  '-7_56', '-6_55', '-5_55', '-4_55', '-3_54', '-3_55', '-2_54', '-1_54',
  '0_53', '0_54', '1_53', '2_52', '2_53', '3_52', '4_52', '5_51',
  '6_51', '7_51', '8_50', '9_50', '10_50', '11_49', '12_49', '13_49',
  '14_48', '15_48', '16_48', '17_47', '18_47', '19_47', '20_46', '21_46', '22_46',
  '24_45', '25_45', '26_44', '27_44', '28_44', '29_43', '30_43', '31_42',
]);

/**
 * @param {{heightAt(x: number, z: number): number | null}} terrain
 * @param {{minX: number, minZ: number, maxX: number, maxZ: number}} rect the tile
 * @param {(field: Float64Array, cols: number, i: number, j: number, fu: number, fv: number) => number} facet
 * @returns {null | {fine: number, has(x: number, z: number): boolean, at(x: number, z: number): number | null,
 *   slope(x: number, z: number, out: number[]): number[] | null}} null where the tile and its margin hold no listed cell
 */
export function farSeam(terrain, rect, facet, cells = FAR_SEAM_CELLS) {
  const S = FAR_STEP;
  const near = cells.filter((key) => {
    const [i, j] = key.split('_').map(Number);
    return (i + 1) * S >= rect.minX - S && i * S <= rect.maxX + S && (j + 1) * S >= rect.minZ - S && j * S <= rect.maxZ + S;
  });
  if (!near.length) return null;
  const listed = new Set(cells);
  const fine = S / SPLIT;
  const real = (x, z) => terrain.heightAt(x, z) ?? 0;
  const is = (i, j) => listed.has(`${i}_${j}`);

  /**
   * The listed cell that holds a point, or null. With `whole`, also null where the point lies on a side or corner shared with
   * an unlisted cell: the height there is that of the far facet anyway, and the original arithmetic keeps it bit for bit.
   */
  const cellOf = (x, z, whole = true) => {
    const u = x / S;
    const v = z / S;
    let found = null;
    for (const i of new Set([Math.floor(u + 1e-6), Math.floor(u - 1e-6)])) {
      for (const j of new Set([Math.floor(v + 1e-6), Math.floor(v - 1e-6)])) {
        if (is(i, j)) found ??= [i, j];
        else if (whole) return null;
      }
    }
    return found;
  };

  const heights = new Map();
  const nodesOf = (i, j) => {
    const key = `${i}_${j}`;
    let h = heights.get(key);
    if (h) return h;
    const n = SPLIT + 1;
    h = new Float64Array(n * n);
    const [a, b, c, d] = [real(i * S, j * S), real((i + 1) * S, j * S), real(i * S, (j + 1) * S), real((i + 1) * S, (j + 1) * S)];
    for (let q = 0; q < n; q++) {
      for (let p = 0; p < n; p++) {
        const [u, v] = [p / SPLIT, q / SPLIT];
        let y;
        if (p === 0 && !is(i - 1, j)) y = a + (c - a) * v;
        else if (p === SPLIT && !is(i + 1, j)) y = b + (d - b) * v;
        else if (q === 0 && !is(i, j - 1)) y = a + (b - a) * u;
        else if (q === SPLIT && !is(i, j + 1)) y = c + (d - c) * u;
        else y = real(i * S + p * fine, j * S + q * fine);
        h[q * n + p] = y;
      }
    }
    heights.set(key, h);
    return h;
  };

  return {
    fine,
    has: (x, z) => cellOf(x, z, false) !== null,
    at(x, z) {
      const cell = cellOf(x, z);
      if (!cell) return null;
      const [i, j] = cell;
      const u = Math.min(SPLIT - 1e-9, Math.max(0, (x - i * S) / fine));
      const v = Math.min(SPLIT - 1e-9, Math.max(0, (z - j * S) / fine));
      return facet(nodesOf(i, j), SPLIT + 1, Math.floor(u), Math.floor(v), u - Math.floor(u), v - Math.floor(v));
    },
    /** Shading normal of the finer ground. On a side shared with an unlisted cell the far slope stays, so light has no step. */
    slope(x, z, out) {
      if (!cellOf(x, z)) return null;
      out[0] = (real(x + fine / 2, z) - real(x - fine / 2, z)) / fine;
      out[1] = (real(x, z + fine / 2) - real(x, z - fine / 2)) / fine;
      return out;
    },
  };
}
