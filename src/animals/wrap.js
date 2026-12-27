// A skin of triangles round a Form: cells of a grid are followed along the surface, each gets one vertex, which is then moved
// onto the surface. Lenses magnify the grid where detail is wanted, i.e. at the head.

/**
 * @typedef {object} Hide dense mesh of a body
 * @property {Float64Array} points     3 per vertex
 * @property {Int32Array} triangles    3 per triangle, counterclockwise from outside
 */

/**
 * Maps the grid to the body: within `inner` metres round `at` the grid is `strength` times finer, from `outer` on it is unchanged.
 * @typedef {{at: number[], strength: number, inner: number, outer: number}} Lens
 */

const CORNER = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
const EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];

/**
 * @param {import('./clay.js').Form} form
 * @param {{cell?: number, lens?: Lens | null}} [o]
 * @returns {Hide}
 */
export function wrap(form, { cell = 0.0125, lens = null } = {}) {
  const [lo, hi] = form.box();
  if (form.floor !== null) lo[1] = Math.max(lo[1], form.floor);
  // The lens is applied from the grid to the body, so that what it magnifies takes up more room in the grid.
  const place = [0, 0, 0];
  const at = (x, y, z) => {
    place[0] = x;
    place[1] = y;
    place[2] = z;
    if (!lens) return;
    const [dx, dy, dz] = [x - lens.at[0], y - lens.at[1], z - lens.at[2]];
    const r = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (r >= lens.outer) return;
    const t = Math.max(0, (r - lens.inner * lens.strength) / (lens.outer - lens.inner * lens.strength));
    const f = 1 / lens.strength + (1 - 1 / lens.strength) * t * t * (3 - 2 * t);
    place[0] = lens.at[0] + dx * f;
    place[1] = lens.at[1] + dy * f;
    place[2] = lens.at[2] + dz * f;
  };
  if (lens) {
    for (let d = 0; d < 3; d++) {
      lo[d] = Math.min(lo[d], lens.at[d] - lens.inner * lens.strength * 1.15);
      hi[d] = Math.max(hi[d], lens.at[d] + lens.inner * lens.strength * 1.15);
    }
  }
  const origin = lo.map((v) => v - 3.37 * cell);
  const [nx, ny, nz] = hi.map((v, d) => Math.ceil((v - origin[d]) / cell) + 4);
  const row = nx;
  const slab = nx * ny;
  const values = new Float32Array(nx * ny * nz).fill(NaN);
  const vertexOf = new Int32Array(nx * ny * nz).fill(-1);
  const valueAt = (i, j, k) => {
    const n = i + j * row + k * slab;
    let v = values[n];
    if (v !== v) {
      at(origin[0] + i * cell, origin[1] + j * cell, origin[2] + k * cell);
      v = form.distance(place[0], place[1], place[2]);
      if (v === 0) v = 1e-9;
      values[n] = v;
    }
    return v;
  };
  const points = [];
  const cells = [];
  const queue = [];
  const corner = new Float64Array(8);
  const visit = (i, j, k) => {
    if (i < 0 || j < 0 || k < 0 || i > nx - 2 || j > ny - 2 || k > nz - 2) return false;
    const n = i + j * row + k * slab;
    if (vertexOf[n] !== -1) return vertexOf[n] >= 0;
    let inside = 0;
    for (let c = 0; c < 8; c++) {
      corner[c] = valueAt(i + CORNER[c][0], j + CORNER[c][1], k + CORNER[c][2]);
      if (corner[c] < 0) inside++;
    }
    if (inside === 0 || inside === 8) {
      vertexOf[n] = -2;
      return false;
    }
    let [sx, sy, sz, count] = [0, 0, 0, 0];
    for (const [a, b] of EDGES) {
      if (corner[a] < 0 === corner[b] < 0) continue;
      const t = corner[a] / (corner[a] - corner[b]);
      sx += CORNER[a][0] + (CORNER[b][0] - CORNER[a][0]) * t;
      sy += CORNER[a][1] + (CORNER[b][1] - CORNER[a][1]) * t;
      sz += CORNER[a][2] + (CORNER[b][2] - CORNER[a][2]) * t;
      count++;
    }
    [sx, sy, sz] = [sx / count, sy / count, sz / count];
    at(origin[0] + (i + sx) * cell, origin[1] + (j + sy) * cell, origin[2] + (k + sz) * cell);
    let [x, y, z] = place;
    // Slope of the values between the corners, then one step along it onto the surface.
    const [a, b, c] = [1 - sx, 1 - sy, 1 - sz];
    const gx = b * c * (corner[1] - corner[0]) + sy * c * (corner[3] - corner[2]) + b * sz * (corner[5] - corner[4]) + sy * sz * (corner[7] - corner[6]);
    const gy = a * c * (corner[2] - corner[0]) + sx * c * (corner[3] - corner[1]) + a * sz * (corner[6] - corner[4]) + sx * sz * (corner[7] - corner[5]);
    const gz = a * b * (corner[4] - corner[0]) + sx * b * (corner[5] - corner[1]) + a * sy * (corner[6] - corner[2]) + sx * sy * (corner[7] - corner[3]);
    const g = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1;
    const step = Math.max(-0.5 * cell, Math.min(0.5 * cell, form.distance(x, y, z)));
    x -= (gx / g) * step;
    y -= (gy / g) * step;
    z -= (gz / g) * step;
    vertexOf[n] = points.length / 3;
    points.push(x, y, z);
    cells.push(i, j, k);
    queue.push(i, j, k);
    return true;
  };
  // The surface is found from the middle of every lump along six directions; most of them end on the same piece.
  for (const middle of form.middles()) {
    const start = lens ? toGrid(middle, at, place) : middle;
    const s = start.map((v, d) => Math.round((v - origin[d]) / cell));
    if (!(valueAt(...s) < 0)) continue;
    for (const [d, sign] of [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]]) {
      const c = [...s];
      const limit = [nx, ny, nz][d] - 2;
      while (c[d] > 0 && c[d] < limit && valueAt(...c) < 0) c[d] += sign;
      if (sign > 0) c[d]--;
      visit(...c);
    }
    while (queue.length) {
      const k = queue.pop();
      const j = queue.pop();
      const i = queue.pop();
      const v = (a, b, c) => valueAt(i + a, j + b, k + c) < 0;
      const mixed = (p, q, r, t) => p !== q || q !== r || r !== t;
      const [v0, v1, v2, v3, v4, v5, v6, v7] = [v(0, 0, 0), v(1, 0, 0), v(0, 1, 0), v(1, 1, 0), v(0, 0, 1), v(1, 0, 1), v(0, 1, 1), v(1, 1, 1)];
      if (mixed(v0, v2, v4, v6)) visit(i - 1, j, k);
      if (mixed(v1, v3, v5, v7)) visit(i + 1, j, k);
      if (mixed(v0, v1, v4, v5)) visit(i, j - 1, k);
      if (mixed(v2, v3, v6, v7)) visit(i, j + 1, k);
      if (mixed(v0, v1, v2, v3)) visit(i, j, k - 1);
      if (mixed(v4, v5, v6, v7)) visit(i, j, k + 1);
    }
  }
  const triangles = [];
  const quad = (a, b, c, d, flip) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    const l = (p, q) => (points[p * 3] - points[q * 3]) ** 2 + (points[p * 3 + 1] - points[q * 3 + 1]) ** 2 + (points[p * 3 + 2] - points[q * 3 + 2]) ** 2;
    if (flip) [b, d] = [d, b];
    if (l(a, c) <= l(b, d)) triangles.push(a, b, c, a, c, d);
    else triangles.push(a, b, d, b, c, d);
  };
  for (let n = 0; n < cells.length; n += 3) {
    const [i, j, k] = [cells[n], cells[n + 1], cells[n + 2]];
    const c = i + j * row + k * slab;
    const here = values[c] < 0;
    if (j > 0 && k > 0 && here !== valueAt(i + 1, j, k) < 0) quad(vertexOf[c], vertexOf[c - row], vertexOf[c - row - slab], vertexOf[c - slab], !here);
    if (i > 0 && k > 0 && here !== valueAt(i, j + 1, k) < 0) quad(vertexOf[c], vertexOf[c - slab], vertexOf[c - slab - 1], vertexOf[c - 1], !here);
    if (i > 0 && j > 0 && here !== valueAt(i, j, k + 1) < 0) quad(vertexOf[c], vertexOf[c - 1], vertexOf[c - 1 - row], vertexOf[c - row], !here);
  }
  return { points: Float64Array.from(points), triangles: Int32Array.from(triangles) };
}

/** Where in the grid a place of the body is: the lens backwards. */
function toGrid(p, at, place) {
  const q = [...p];
  for (let n = 0; n < 12; n++) {
    at(...q);
    for (let d = 0; d < 3; d++) q[d] += (p[d] - place[d]) * 1.2;
  }
  return q;
}
