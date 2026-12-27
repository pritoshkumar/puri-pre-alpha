// Fewer triangles for the same shape: edge collapses in the order of the error they cause (Garland and Heckbert 1997,
// quadric error metrics). Every remaining vertex is one of the original vertices, so colours, slots and skin weights stay
// valid and need no interpolation.
//
// Works on several parts at once, because a character's budget is for the whole figure. Vertices at the same place count as
// one for the topology; a wedge (same place, other colour or normal) is kept apart in the output. Borders between surfaces
// with texture coordinates of their own stay where they are, and closed surfaces get their seam back at the end.

/**
 * @param {import('./skinned_mesh.js').SkinnedPart[]} parts
 * @param {number} target      number of triangles wanted for all parts together
 * @param {object} [o]
 * @param {(part: import('./skinned_mesh.js').SkinnedPart, v: number) => number} [o.importance]  > 1 keeps detail there; Infinity
 *   keeps the vertex as it is
 * @returns {import('./skinned_mesh.js').SkinnedPart[]}
 */
export function simplify(parts, target, { importance = () => 1 } = {}) {
  // --- one list of points and triangles over all parts
  const partOf = [];
  const vertexOf = [];
  const offsets = [];
  let count = 0;
  for (const part of parts) {
    offsets.push(count);
    for (let v = 0; v < part.positions.length / 3; v++) {
      partOf.push(offsets.length - 1);
      vertexOf.push(v);
    }
    count += part.positions.length / 3;
  }
  const get = (array, g, size, out) => {
    const at = vertexOf[g] * size;
    for (let k = 0; k < size; k++) out[k] = parts[partOf[g]][array][at + k];
    return out;
  };

  // Points: places in space, per material.
  const pointOf = new Int32Array(count);
  const place = new Map();
  const wedges = [];
  const px = [];
  const py = [];
  const pz = [];
  const p3 = [0, 0, 0];
  for (let g = 0; g < count; g++) {
    get('positions', g, 3, p3);
    const key = `${partOf[g]} ${Math.round(p3[0] * 2e5)} ${Math.round(p3[1] * 2e5)} ${Math.round(p3[2] * 2e5)}`;
    let id = place.get(key);
    if (id === undefined) {
      id = wedges.length;
      place.set(key, id);
      wedges.push([]);
      px.push(p3[0]);
      py.push(p3[1]);
      pz.push(p3[2]);
    }
    wedges[id].push(g);
    pointOf[g] = id;
  }
  const points = wedges.length;

  // Triangles as corners (wedges).
  const corners = [];
  parts.forEach((part, k) => {
    for (let i = 0; i < part.indices.length; i += 3) {
      const t = [part.indices[i] + offsets[k], part.indices[i + 1] + offsets[k], part.indices[i + 2] + offsets[k]];
      const [a, b, c] = t.map((g) => pointOf[g]);
      if (a !== b && b !== c && c !== a) corners.push(t);
    }
  });
  let alive = corners.length;
  const dead = new Uint8Array(corners.length);
  /** @type {Set<number>[]} */
  const fan = Array.from({ length: points }, () => new Set());
  corners.forEach((t, i) => t.forEach((g) => fan[pointOf[g]].add(i)));

  // --- quadrics
  const Q = new Float64Array(points * 10);
  const addPlane = (p, a, b, c, d, w) => {
    const o = p * 10;
    Q[o] += w * a * a; Q[o + 1] += w * a * b; Q[o + 2] += w * a * c; Q[o + 3] += w * a * d;
    Q[o + 4] += w * b * b; Q[o + 5] += w * b * c; Q[o + 6] += w * b * d;
    Q[o + 7] += w * c * c; Q[o + 8] += w * c * d;
    Q[o + 9] += w * d * d;
  };
  const errorAt = (q1, q2, p) => {
    const o1 = q1 * 10;
    const o2 = q2 * 10;
    const x = px[p];
    const y = py[p];
    const z = pz[p];
    const s = (k) => Q[o1 + k] + Q[o2 + k];
    return s(0) * x * x + 2 * s(1) * x * y + 2 * s(2) * x * z + 2 * s(3) * x + s(4) * y * y + 2 * s(5) * y * z + 2 * s(6) * y + s(7) * z * z + 2 * s(8) * z + s(9);
  };
  const normalOf = (a, b, c) => {
    const ux = px[b] - px[a];
    const uy = py[b] - py[a];
    const uz = pz[b] - pz[a];
    const vx = px[c] - px[a];
    const vy = py[c] - py[a];
    const vz = pz[c] - pz[a];
    return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
  };
  const weight = new Float64Array(points);
  const locked = new Uint8Array(points);
  for (let p = 0; p < points; p++) {
    weight[p] = Math.max(...wedges[p].map((g) => importance(parts[partOf[g]], vertexOf[g])));
    if (weight[p] === Infinity) {
      locked[p] = 1;
      weight[p] = 1;
    }
  }

  const edges = new Map();
  corners.forEach((t, i) => {
    const [a, b, c] = t.map((g) => pointOf[g]);
    const n = normalOf(a, b, c);
    const l = Math.hypot(...n);
    if (l > 1e-12) {
      const [nx, ny, nz] = n.map((v) => v / l);
      const d = -(nx * px[a] + ny * py[a] + nz * pz[a]);
      const area = l / 2;
      for (const p of [a, b, c]) addPlane(p, nx, ny, nz, d, area * weight[p]);
    }
    for (const [u, v] of [[a, b], [b, c], [c, a]]) {
      const key = u < v ? u * points + v : v * points + u;
      const list = edges.get(key);
      if (list) list.push(i);
      else edges.set(key, [i]);
    }
  });

  // Open edges and colour borders must not wander: add planes standing on them.
  const slotAt = (g) => parts[partOf[g]].slots[vertexOf[g]];
  for (const [key, list] of edges) {
    const u = Math.floor(key / points);
    const v = key % points;
    let border = 0;
    if (list.length === 1) border = 1;
    else {
      // The same edge seen from two triangles with different colours.
      const slotsOf = (i) => corners[i].filter((g) => pointOf[g] === u || pointOf[g] === v).map(slotAt).join();
      const third = (i) => slotAt(corners[i].find((g) => pointOf[g] !== u && pointOf[g] !== v));
      if (slotsOf(list[0]) !== slotsOf(list[1]) || third(list[0]) !== third(list[1])) border = 0.5;
    }
    if (border === 0) continue;
    const t = corners[list[0]].map((g) => pointOf[g]);
    const n = normalOf(...t);
    const ex = px[v] - px[u];
    const ey = py[v] - py[u];
    const ez = pz[v] - pz[u];
    let m = [ey * n[2] - ez * n[1], ez * n[0] - ex * n[2], ex * n[1] - ey * n[0]];
    const l = Math.hypot(...m);
    if (l < 1e-14) continue;
    m = m.map((x) => x / l);
    const d = -(m[0] * px[u] + m[1] * py[u] + m[2] * pz[u]);
    const w = border * (ex * ex + ey * ey + ez * ez) * 2.5;
    addPlane(u, ...m, d, w * weight[u]);
    addPlane(v, ...m, d, w * weight[v]);
  }

  // Which colours meet at a point. A point may only move onto one that has all of its colours, so that a border stays a
  // border: it can lose points along its length but never bleeds into the cloth beside it.
  const colours = new Uint32Array(points);
  // The dark inside of a hem counts as a colour of its own.
  const colourAt = (g) => slotAt(g) + (parts[partOf[g]].tints[vertexOf[g] * 4 + 3] < 90 ? 8 : 0);
  for (let p = 0; p < points; p++) for (const g of wedges[p]) colours[p] |= 1 << colourAt(g);

  // The same goes for the surfaces that meet at a point.
  const chartOf = (g) => parts[partOf[g]].charts?.[vertexOf[g]] ?? 0;
  const charts = wedges.map((list) => [...new Set(list.map(chartOf))]);

  // --- skin weights: vertices that move differently should not be merged
  const influence = (g) => {
    const part = parts[partOf[g]];
    const at = vertexOf[g] * 4;
    return [0, 1, 2, 3].map((k) => [part.skinIndices[at + k], part.skinWeights[at + k] / 255]);
  };
  const skinDistance = (g, h) => {
    const a = influence(g);
    const b = influence(h);
    let d = 0;
    for (const [j, w] of a) if (w > 0) d += Math.abs(w - (b.find((x) => x[0] === j && x[1] > 0)?.[1] ?? 0));
    for (const [j, w] of b) if (w > 0 && !a.some((x) => x[0] === j && x[1] > 0)) d += w;
    return d / 2;
  };
  const tintDistance = (g, h) => {
    const a = parts[partOf[g]].tints;
    const b = parts[partOf[h]].tints;
    const i = vertexOf[g] * 4;
    const j = vertexOf[h] * 4;
    return (Math.abs(a[i] - b[j]) + Math.abs(a[i + 1] - b[j + 1]) + Math.abs(a[i + 2] - b[j + 2])) / 765 + Math.abs(a[i + 3] - b[j + 3]) / 400;
  };

  /** Which wedge of point `to` replaces wedge g of point `from`? Prefer the same colour, the same surface, the nearest normal. */
  const na = [0, 0, 0];
  const nb = [0, 0, 0];
  const match = (g, to) => {
    let best = -1;
    let least = Infinity;
    get('normals', g, 3, na);
    for (const h of wedges[to]) {
      get('normals', h, 3, nb);
      const cost = (colourAt(h) === colourAt(g) ? 0 : 10) + (chartOf(h) === chartOf(g) ? 0 : 4) + (1 - (na[0] * nb[0] + na[1] * nb[1] + na[2] * nb[2])) + tintDistance(g, h);
      if (cost < least) {
        least = cost;
        best = h;
      }
    }
    return [best, least];
  };

  // --- candidates in a heap; stale entries are recognised by version
  const version = new Uint32Array(points);
  const gone = new Uint8Array(points);
  const heap = [];
  const swap = (i, j) => {
    const t = heap[i];
    heap[i] = heap[j];
    heap[j] = t;
  };
  const push = (e) => {
    heap.push(e);
    let i = heap.length - 1;
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (heap[up].cost < heap[i].cost || (heap[up].cost === heap[i].cost && heap[up].id <= heap[i].id)) break;
      swap(i, up);
      i = up;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        let k = i;
        for (const c of [2 * i + 1, 2 * i + 2]) {
          if (c < heap.length && (heap[c].cost < heap[k].cost || (heap[c].cost === heap[k].cost && heap[c].id < heap[k].id))) k = c;
        }
        if (k === i) break;
        swap(i, k);
        i = k;
      }
    }
    return top;
  };
  let serial = 0;

  /** Cost of moving point `from` onto `to`; Infinity when it is not allowed. */
  const costOf = (from, to) => {
    if (locked[from] || locked[to] || (colours[from] & ~colours[to]) !== 0 || charts[from].some((c) => !charts[to].includes(c))) return Infinity;
    const length2 = (px[from] - px[to]) ** 2 + (py[from] - py[to]) ** 2 + (pz[from] - pz[to]) ** 2;
    // A colour must survive: every colour at `from` needs a partner at `to`.
    let look = 0;
    for (const g of wedges[from]) {
      const [h, c] = match(g, to);
      if (c >= 10) {
        // Vanishing colours are only acceptable for the inside of a uniform region.
        look += 0.02;
      } else look += 0.0012 * c;
      // Weights that change evenly along a limb do no harm: only their unevenness does, about the square of the difference.
      look += 1.5e-4 * skinDistance(g, h) ** 2;
    }
    return Math.max(0, errorAt(from, to, to)) + (look / wedges[from].length) * length2 * weight[from] + 1e-9 * length2;
  };
  const neighbours = (p) => {
    const out = new Set();
    for (const i of fan[p]) for (const g of corners[i]) if (pointOf[g] !== p) out.add(pointOf[g]);
    return out;
  };
  const offer = (u, v) => {
    const a = costOf(u, v);
    const b = costOf(v, u);
    const cost = Math.min(a, b);
    if (cost === Infinity) return;
    push({ cost, from: a <= b ? u : v, to: a <= b ? v : u, vu: version[u], vv: version[v], u, v, id: serial++ });
  };
  for (const key of edges.keys()) offer(Math.floor(key / points), key % points);

  /** Would the collapse turn a triangle over or break the surface? */
  const allowed = (from, to) => {
    const shared = [];
    for (const i of fan[from]) {
      const t = corners[i].map((g) => pointOf[g]);
      if (t.includes(to)) {
        shared.push(t.find((p) => p !== from && p !== to));
        continue;
      }
      const before = normalOf(...t);
      const after = normalOf(...t.map((p) => (p === from ? to : p)));
      const l = Math.hypot(...before) * Math.hypot(...after);
      if (Math.hypot(...after) < 1e-10) return false;
      if (before[0] * after[0] + before[1] * after[1] + before[2] * after[2] < 0.22 * l) return false;
    }
    // Link condition: the only common neighbours are the third corners of the shared triangles.
    const a = neighbours(from);
    let common = 0;
    for (const p of neighbours(to)) if (a.has(p)) common++;
    return common <= shared.length;
  };

  while (alive > target && heap.length) {
    const e = pop();
    if (gone[e.u] || gone[e.v] || version[e.u] !== e.vu || version[e.v] !== e.vv) continue;
    const { from, to } = e;
    if (!allowed(from, to)) {
      // The other way round may still work.
      if (!allowed(to, from) || costOf(to, from) === Infinity) continue;
      collapse(to, from);
    } else collapse(from, to);
  }

  function collapse(from, to) {
    const partner = new Map(wedges[from].map((g) => [g, match(g, to)[0]]));
    for (const i of [...fan[from]]) {
      const t = corners[i];
      if (t.some((g) => pointOf[g] === to)) {
        dead[i] = 1;
        alive--;
        for (const g of t) fan[pointOf[g]].delete(i);
        continue;
      }
      for (let k = 0; k < 3; k++) if (pointOf[t[k]] === from) t[k] = partner.get(t[k]) ?? match(t[k], to)[0];
      fan[to].add(i);
    }
    fan[from].clear();
    gone[from] = 1;
    for (let k = 0; k < 10; k++) Q[to * 10 + k] += Q[from * 10 + k];
    weight[to] = Math.max(weight[to], weight[from] * 0.9);
    version[to]++;
    for (const p of neighbours(to)) offer(to, p);
  }

  /** How many rounds to add to each corner's texture coordinates, so that a triangle lies in one piece on a closed surface. */
  function unroll(part, t) {
    const chart = chartOf(t[0]);
    const turn = part.turns?.[chart];
    if (!turn || (turn[0] === 0 && turn[1] === 0) || t.some((g) => chartOf(g) !== chart)) return [0, 0, 0];
    const e = turn[0] ? 0 : 1;
    const at = t.map((g) => part.uvs[vertexOf[g] * 2 + e] / turn[e]);
    const rounds = at.map((v) => Math.round(at[0] - v));
    const whole = Math.floor((at[0] + rounds[0] + at[1] + rounds[1] + at[2] + rounds[2]) / 3);
    return rounds.map((r) => r - whole);
  }

  // --- normals: those of the detailed surface, except where its folds are gone
  const faceSum = new Map();
  corners.forEach((t, i) => {
    if (dead[i]) return;
    const n = normalOf(...t.map((g) => pointOf[g]));
    for (const g of t) {
      const p = pointOf[g];
      let list = faceSum.get(p);
      if (!list) faceSum.set(p, (list = []));
      list.push(n);
    }
  });
  const shadingNormal = (g) => {
    get('normals', g, 3, na);
    const sum = [0, 0, 0];
    for (const n of faceSum.get(pointOf[g])) {
      const l = Math.hypot(...n) || 1;
      if ((n[0] * na[0] + n[1] * na[1] + n[2] * na[2]) / l > -0.1) for (let e = 0; e < 3; e++) sum[e] += n[e];
    }
    const l = Math.hypot(...sum);
    if (l < 1e-12) return [...na];
    const c = (sum[0] * na[0] + sum[1] * na[1] + sum[2] * na[2]) / l;
    const t = Math.max(0, Math.min(1, (0.965 - c) / 0.13)); // from 15 degrees on, fully at 33
    const out = [0, 1, 2].map((e) => na[e] * (1 - t) + (sum[e] / l) * t);
    const m = Math.hypot(...out) || 1;
    return out.map((v) => v / m);
  };

  // --- back to parts
  return parts
    .map((part, k) => {
      const map = new Map();
      const order = [];
      const normals = [];
      const uvs = [];
      const indices = [];
      corners.forEach((t, i) => {
        if (dead[i] || partOf[t[0]] !== k) return;
        const rounds = unroll(part, t);
        t.forEach((g, c) => {
          const key = `${g} ${rounds[c]}`;
          if (!map.has(key)) {
            map.set(key, order.length);
            order.push(vertexOf[g]);
            normals.push(...shadingNormal(g));
            const turn = part.turns?.[chartOf(g)] ?? [0, 0];
            uvs.push(part.uvs[vertexOf[g] * 2] + rounds[c] * turn[0], part.uvs[vertexOf[g] * 2 + 1] + rounds[c] * turn[1]);
          }
          indices.push(map.get(key));
        });
        // Where a fold has been flattened the triangle may have turned over: its normals tell which side is outside.
        const [a, b, c] = indices.slice(-3);
        const n = normalOf(...t.map((g) => pointOf[g]));
        const facing = [a, b, c].reduce((s, v) => s + n[0] * normals[v * 3] + n[1] * normals[v * 3 + 1] + n[2] * normals[v * 3 + 2], 0);
        if (facing < 0) indices.splice(-2, 2, c, b);
      });
      const pick = (name, size) => {
        const out = new part[name].constructor(order.length * size);
        order.forEach((v, i) => {
          for (let e = 0; e < size; e++) out[i * size + e] = part[name][v * size + e];
        });
        return out;
      };
      return {
        material: part.material,
        positions: pick('positions', 3), normals: Float32Array.from(normals), uvs: Float32Array.from(uvs), tints: pick('tints', 4),
        skinIndices: pick('skinIndices', 4), skinWeights: pick('skinWeights', 4), slots: pick('slots', 1),
        indices: Uint32Array.from(indices),
      };
    })
    .filter((part) => part.indices.length > 0);
}
