// Fewer triangles for a hide: edges are collapsed in the order of the error they cause (quadrics after Garland and Heckbert
// 1997), with borders between colours kept as lines. Everything lies in typed arrays, because hides are dense and a body has
// to be ready within a second. What else a vertex knows (normal, colour, joints) is asked of the clay afterwards.

/**
 * @param {{points: Float64Array, triangles: Int32Array, labels?: Uint8Array}} hide labels: number of the patch of each triangle
 * @param {number} target triangles wanted
 * @param {{weight?: Float32Array, border?: number, rough?: boolean}} [o] weight: how much an error counts at each vertex; border: the same for lines
 *   between patches; rough: slivers and sharp folds are allowed, for figures of a hundred triangles
 * @returns {{points: Float64Array, triangles: Int32Array, labels: Uint8Array, weight: Float32Array}}
 */
export function thin({ points, triangles, labels }, target, { weight, border = 6, rough = false } = {}) {
  const n = points.length / 3;
  const m = triangles.length / 3;
  const P = Float64Array.from(points);
  const T = Int32Array.from(triangles);
  const L = labels ?? new Uint8Array(m);
  const W = weight ? Float32Array.from(weight) : new Float32Array(n).fill(1);
  const Q = new Float64Array(n * 10);
  const dead = new Uint8Array(m);
  /** Corners of a vertex as a chain: first, last, and the next one of each corner. */
  const first = new Int32Array(n).fill(-1);
  const last = new Int32Array(n).fill(-1);
  const next = new Int32Array(m * 3).fill(-1);
  for (let c = 0; c < m * 3; c++) {
    const v = T[c];
    if (first[v] < 0) first[v] = c;
    else next[last[v]] = c;
    last[v] = c;
  }
  const plane = (v, a, b, c, d, w) => {
    const o = v * 10;
    Q[o] += a * a * w;
    Q[o + 1] += a * b * w;
    Q[o + 2] += a * c * w;
    Q[o + 3] += a * d * w;
    Q[o + 4] += b * b * w;
    Q[o + 5] += b * c * w;
    Q[o + 6] += b * d * w;
    Q[o + 7] += c * c * w;
    Q[o + 8] += c * d * w;
    Q[o + 9] += d * d * w;
  };
  for (let t = 0; t < m; t++) {
    const [i, j, k] = [T[t * 3], T[t * 3 + 1], T[t * 3 + 2]];
    const [ax, ay, az] = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
    const [ux, uy, uz] = [P[j * 3] - ax, P[j * 3 + 1] - ay, P[j * 3 + 2] - az];
    const [vx, vy, vz] = [P[k * 3] - ax, P[k * 3 + 1] - ay, P[k * 3 + 2] - az];
    let [x, y, z] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const l = Math.sqrt(x * x + y * y + z * z);
    if (l < 1e-14) continue;
    x /= l;
    y /= l;
    z /= l;
    const d = -(x * ax + y * ay + z * az);
    for (let e = 0; e < 3; e++) {
      const v = T[t * 3 + e];
      plane(v, x, y, z, d, (l / 6) * W[v]);
      // A little pull towards where the vertex was: keeps triangles well shaped where the surface is flat.
      const s = (l / 6) * W[v] * 0.004;
      const o = v * 10;
      const [px, py, pz] = [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]];
      Q[o] += s;
      Q[o + 4] += s;
      Q[o + 7] += s;
      Q[o + 3] -= s * px;
      Q[o + 6] -= s * py;
      Q[o + 8] -= s * pz;
      Q[o + 9] += s * (px * px + py * py + pz * pz);
    }
  }

  const mark = new Int32Array(n).fill(-1);
  const seen = new Int32Array(n);
  let stamp = 0;
  const around = new Int32Array(4096);
  /** Neighbours of v in `around`; seen[w] = triangles at the edge v-w. */
  const neighbours = (v) => {
    stamp++;
    let count = 0;
    let before = -1;
    for (let c = first[v]; c >= 0; c = next[c]) {
      const t = (c / 3) | 0;
      if (dead[t]) {
        // Drop corners of triangles that are gone while passing.
        if (before < 0) first[v] = next[c];
        else next[before] = next[c];
        if (last[v] === c) last[v] = before;
        continue;
      }
      before = c;
      for (let e = 0; e < 3; e++) {
        const w = T[t * 3 + e];
        if (w === v) continue;
        if (mark[w] !== stamp) {
          mark[w] = stamp;
          seen[w] = 0;
          if (count < 4096) around[count++] = w;
        }
        seen[w]++;
      }
    }
    return count;
  };

  // Lines between patches: walls across the surface, so that the lines stay where they are.
  /** Edges of such lines at a vertex. */
  const lines = new Uint8Array(n);
  const isLine = (u, v) => {
    let label = -1;
    let count = 0;
    let mixed = false;
    for (let c = first[u]; c >= 0; c = next[c]) {
      const t = (c / 3) | 0;
      if (dead[t] || (T[t * 3] !== v && T[t * 3 + 1] !== v && T[t * 3 + 2] !== v)) continue;
      count++;
      if (label < 0) label = L[t];
      else if (label !== L[t]) mixed = true;
    }
    return mixed || count !== 2;
  };
  for (let t = 0; t < m; t++) {
    for (let e = 0; e < 3; e++) {
      const [u, v] = [T[t * 3 + e], T[t * 3 + ((e + 1) % 3)]];
      if (u > v || !isLine(u, v)) continue;
      if (!rough) {
        lines[u] = Math.min(9, lines[u] + 1);
        lines[v] = Math.min(9, lines[v] + 1);
      }
      const w = T[t * 3 + ((e + 2) % 3)];
      const [ux, uy, uz] = [P[v * 3] - P[u * 3], P[v * 3 + 1] - P[u * 3 + 1], P[v * 3 + 2] - P[u * 3 + 2]];
      const [vx, vy, vz] = [P[w * 3] - P[u * 3], P[w * 3 + 1] - P[u * 3 + 1], P[w * 3 + 2] - P[u * 3 + 2]];
      const [nx, ny, nz] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
      let [x, y, z] = [uy * nz - uz * ny, uz * nx - ux * nz, ux * ny - uy * nx];
      const l = Math.sqrt(x * x + y * y + z * z);
      if (l < 1e-18) continue;
      x /= l;
      y /= l;
      z /= l;
      const d = -(x * P[u * 3] + y * P[u * 3 + 1] + z * P[u * 3 + 2]);
      const s = (ux * ux + uy * uy + uz * uz) * border;
      plane(u, x, y, z, d, s * W[u]);
      plane(v, x, y, z, d, s * W[v]);
    }
  }

  // The queue of edges, cheapest first. An entry is stale when one of its vertices has changed since.
  let room = m * 6 + 1024;
  let cost = new Float64Array(room);
  let from = new Int32Array(room);
  let to = new Int32Array(room);
  let age = new Int32Array(room);
  const version = new Int32Array(n);
  let size = 0;
  const spot = [0, 0, 0];
  const q = new Float64Array(10);
  const error = (x, y, z) => q[0] * x * x + 2 * q[1] * x * y + 2 * q[2] * x * z + 2 * q[3] * x + q[4] * y * y + 2 * q[5] * y * z + 2 * q[6] * y + q[7] * z * z + 2 * q[8] * z + q[9];
  /** Best place for u and v together in `spot`; returns the error there. */
  const weigh = (u, v) => {
    for (let e = 0; e < 10; e++) q[e] = Q[u * 10 + e] + Q[v * 10 + e];
    const [a, b] = [u * 3, v * 3];
    // A vertex on a line stays on it, the end of a line stays where it is.
    const [lu, lv] = [lines[u], lines[v]];
    if (lu !== lv && (lu === 0 || lv === 0 || lu > 2 || lv > 2)) {
      const o = lv === 0 || (lu > 2 && lv <= 2) ? a : b;
      spot[0] = P[o];
      spot[1] = P[o + 1];
      spot[2] = P[o + 2];
      return error(spot[0], spot[1], spot[2]);
    }
    const c00 = q[4] * q[7] - q[5] * q[5];
    const c01 = q[2] * q[5] - q[1] * q[7];
    const c02 = q[1] * q[5] - q[2] * q[4];
    const det = q[0] * c00 + q[1] * c01 + q[2] * c02;
    const trace = q[0] + q[4] + q[7];
    const [mx, my, mz] = [(P[a] + P[b]) / 2, (P[a + 1] + P[b + 1]) / 2, (P[a + 2] + P[b + 2]) / 2];
    if (Math.abs(det) > 1e-9 * trace * trace * trace) {
      const c11 = q[0] * q[7] - q[2] * q[2];
      const c12 = q[1] * q[2] - q[0] * q[5];
      const c22 = q[0] * q[4] - q[1] * q[1];
      const x = -(c00 * q[3] + c01 * q[6] + c02 * q[8]) / det;
      const y = -(c01 * q[3] + c11 * q[6] + c12 * q[8]) / det;
      const z = -(c02 * q[3] + c12 * q[6] + c22 * q[8]) / det;
      const long = (P[a] - P[b]) ** 2 + (P[a + 1] - P[b + 1]) ** 2 + (P[a + 2] - P[b + 2]) ** 2;
      if ((x - mx) ** 2 + (y - my) ** 2 + (z - mz) ** 2 < 2.2 * long) {
        spot[0] = x;
        spot[1] = y;
        spot[2] = z;
        return error(x, y, z);
      }
    }
    const [ea, eb, em] = [error(P[a], P[a + 1], P[a + 2]), error(P[b], P[b + 1], P[b + 2]), error(mx, my, mz)];
    if (em <= ea && em <= eb) {
      spot[0] = mx;
      spot[1] = my;
      spot[2] = mz;
      return em;
    }
    const o = ea <= eb ? a : b;
    spot[0] = P[o];
    spot[1] = P[o + 1];
    spot[2] = P[o + 2];
    return Math.min(ea, eb);
  };
  const swap = (i, j) => {
    [cost[i], cost[j]] = [cost[j], cost[i]];
    [from[i], from[j]] = [from[j], from[i]];
    [to[i], to[j]] = [to[j], to[i]];
    [age[i], age[j]] = [age[j], age[i]];
  };
  const push = (u, v, c) => {
    if (size === room) {
      room *= 2;
      const grow = (a, A) => { const b = new A(room); b.set(a); return b; };
      cost = grow(cost, Float64Array);
      from = grow(from, Int32Array);
      to = grow(to, Int32Array);
      age = grow(age, Int32Array);
    }
    const a = version[u] + version[v];
    let i = size++;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (cost[p] <= c) break;
      cost[i] = cost[p];
      from[i] = from[p];
      to[i] = to[p];
      age[i] = age[p];
      i = p;
    }
    cost[i] = c;
    from[i] = u;
    to[i] = v;
    age[i] = a;
  };
  const pop = () => {
    swap(0, --size);
    const [c, u, v, a] = [cost[0], from[0], to[0], age[0]];
    let i = 0;
    for (;;) {
      let k = 2 * i + 1;
      if (k >= size) break;
      if (k + 1 < size && cost[k + 1] < cost[k]) k++;
      if (cost[k] >= c) break;
      cost[i] = cost[k];
      from[i] = from[k];
      to[i] = to[k];
      age[i] = age[k];
      i = k;
    }
    cost[i] = c;
    from[i] = u;
    to[i] = v;
    age[i] = a;
  };
  for (let v = 0; v < n; v++) {
    const count = neighbours(v);
    for (let k = 0; k < count; k++) if (around[k] > v) push(v, around[k], weigh(v, around[k]));
  }

  /** Would a triangle of v, except those at the edge to `other`, turn over or become a sliver with v at `spot`? */
  const spoils = (v, other) => {
    for (let c = first[v]; c >= 0; c = next[c]) {
      const t = (c / 3) | 0;
      if (dead[t]) continue;
      const e = c - t * 3;
      const [i, j] = [T[t * 3 + ((e + 1) % 3)], T[t * 3 + ((e + 2) % 3)]];
      if (i === other || j === other) continue;
      const [ax, ay, az] = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
      const [ux, uy, uz] = [P[j * 3] - ax, P[j * 3 + 1] - ay, P[j * 3 + 2] - az];
      const [vx, vy, vz] = [P[v * 3] - ax, P[v * 3 + 1] - ay, P[v * 3 + 2] - az];
      const [wx, wy, wz] = [spot[0] - ax, spot[1] - ay, spot[2] - az];
      const [nx, ny, nz] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
      const [ox, oy, oz] = [uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx];
      const before = nx * nx + ny * ny + nz * nz;
      const after = ox * ox + oy * oy + oz * oz;
      const same = nx * ox + ny * oy + nz * oz;
      if (same <= 0 || (!rough && same * same < 0.08 * before * after)) return true;
      const long = Math.max(ux * ux + uy * uy + uz * uz, wx * wx + wy * wy + wz * wz, (wx - ux) ** 2 + (wy - uy) ** 2 + (wz - uz) ** 2);
      if (!rough && after < 0.0025 * long * long && after < before) return true;
    }
    return false;
  };

  /** Two triangles of u back to back, with nothing between them, are dropped. @returns how many */
  const flatten = (u) => {
    let count = 0;
    for (let c = first[u]; c >= 0; c = next[c]) {
      const t = (c / 3) | 0;
      if (dead[t]) continue;
      const e = c - t * 3;
      const [i, j] = [T[t * 3 + ((e + 1) % 3)], T[t * 3 + ((e + 2) % 3)]];
      for (let d = next[c]; d >= 0; d = next[d]) {
        const o = (d / 3) | 0;
        const f = d - o * 3;
        if (dead[o] || T[o * 3 + ((f + 1) % 3)] !== j || T[o * 3 + ((f + 2) % 3)] !== i) continue;
        dead[t] = dead[o] = 1;
        count += 2;
        break;
      }
    }
    return count;
  };

  let alive = m;
  for (let t = 0; t < m; t++) if (T[t * 3] === T[t * 3 + 1] || T[t * 3 + 1] === T[t * 3 + 2] || T[t * 3] === T[t * 3 + 2]) { dead[t] = 1; alive--; }
  // Errors only grow. So an edge whose ends have changed is weighed anew when its turn comes, and goes back when it is no longer the cheapest.
  const into = new Int32Array(n).map((_, v) => v);
  const find = (v) => {
    while (into[v] !== v) v = into[v] = into[into[v]];
    return v;
  };
  const refused = new Uint8Array(n);
  /** Not now, perhaps later when the neighbourhood has changed. */
  const later = (u, v, c) => {
    if (refused[u]++ < 40) push(u, v, c * 2 + 1e-12);
  };
  while (alive > target && size > 0) {
    const [u, v, a, c] = [find(from[0]), find(to[0]), age[0], cost[0]];
    pop();
    if (u === v) continue;
    if (version[u] + version[v] !== a) {
      const now = weigh(u, v);
      if (size > 0 && now > cost[0]) {
        push(u, v, now);
        continue;
      }
    }
    if (lines[u] && lines[v] && !isLine(u, v)) continue; // would pinch a patch
    // Only the triangles at the edge may have both ends as neighbours, or a fold with nothing in it appears.
    neighbours(u);
    const before = stamp;
    let shared = 0;
    let doubled = 0;
    for (let c = first[v]; c >= 0; c = next[c]) {
      const t = (c / 3) | 0;
      if (dead[t]) continue;
      for (let e = 0; e < 3; e++) {
        const w = T[t * 3 + e];
        if (w === u) shared++;
        else if (w !== v && mark[w] === before) {
          doubled++;
          mark[w] = -1;
        }
      }
    }
    if (shared === 0 || (!rough && shared > 2)) continue;
    if (doubled !== shared && !rough) {
      later(u, v, c);
      continue;
    }
    weigh(u, v);
    if (spoils(u, v) || spoils(v, u)) {
      later(u, v, c);
      continue;
    }
    P[u * 3] = spot[0];
    P[u * 3 + 1] = spot[1];
    P[u * 3 + 2] = spot[2];
    for (let e = 0; e < 10; e++) Q[u * 10 + e] += Q[v * 10 + e];
    W[u] = Math.max(W[u], W[v]);
    lines[u] = lines[u] && lines[v] ? Math.max(lines[u], lines[v]) : lines[u] + lines[v];
    into[v] = u;
    version[u] += version[v] + 1;
    refused[u] = 0;
    for (let c = first[v]; c >= 0; c = next[c]) {
      const t = (c / 3) | 0;
      if (dead[t]) continue;
      if (T[t * 3] === u || T[t * 3 + 1] === u || T[t * 3 + 2] === u) {
        dead[t] = 1;
        alive--;
      } else T[c] = u;
    }
    if (first[u] < 0) first[u] = first[v];
    else next[last[u]] = first[v];
    last[u] = last[v];
    if (rough && doubled !== shared) alive -= flatten(u);
  }

  const number = new Int32Array(n).fill(-1);
  const [outP, outT, outL, outW] = [[], [], [], []];
  for (let t = 0; t < m; t++) {
    if (dead[t]) continue;
    for (let e = 0; e < 3; e++) {
      const v = T[t * 3 + e];
      if (number[v] < 0) {
        number[v] = outW.length;
        outP.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]);
        outW.push(W[v]);
      }
      outT.push(number[v]);
    }
    outL.push(L[t]);
  }
  return { points: Float64Array.from(outP), triangles: Int32Array.from(outT), labels: Uint8Array.from(outL), weight: Float32Array.from(outW) };
}
