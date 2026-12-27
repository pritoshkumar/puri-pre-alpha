// Routing on the walkable network (data/world/graph.json and roads.json, docs/ARCHITECTURE.md section 5).
//
// Points are snapped to the nearest place on an edge, not to nodes. A target that cannot be reached on the network gives
// null and a reason; no route ever contains a stretch that is not in the graph, or one that the caller has closed.

const CELL = 25;

/** What to call an edge whose street has no name in the data. */
const UNNAMED = Object.freeze({
  street: 'unnamed lane',
  path: 'unnamed lane',
  steps: 'unnamed steps',
  area: 'open ground',
  access: 'open ground',
});
const isOpenGround = (kind) => kind === 'area' || kind === 'access';

/** Turns smaller than this many degrees are "straight on". */
const STRAIGHT = 28;
const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
const TURN_TEXT = Object.freeze({
  left: 'Turn left',
  right: 'Turn right',
  'slight-left': 'Bear left',
  'slight-right': 'Bear right',
  'sharp-left': 'Turn sharp left',
  'sharp-right': 'Turn sharp right',
  'u-turn': 'Turn round',
});

/**
 * @typedef {object} Snap a place on the network
 * @property {number} edge       index into NavGraph.edges
 * @property {number} along      metres from the start (node a) of the edge
 * @property {number} x
 * @property {number} z
 * @property {number} dist       metres between the requested point and (x, z)
 * @property {number} component  0 is the longest connected part of the network
 */

/**
 * @typedef {object} Leg one edge of a route, or the part of it that is used
 * @property {number} edge
 * @property {string} id
 * @property {boolean} forward   walked from node a towards node b
 * @property {number} from       metres along the edge where the leg starts and ends (from > to when not forward)
 * @property {number} to
 * @property {number} at         metres from the start of the route
 */

/**
 * @typedef {object} Route
 * @property {Array<[number, number]>} line from the snapped start to the snapped target
 * @property {Float64Array} cum             distance from the start for every point of `line`
 * @property {Leg[]} edges
 * @property {number} length
 * @property {Snap} from
 * @property {Snap} to
 */

/**
 * @typedef {object} RouteFailure
 * @property {false} ok
 * @property {'empty-network' | 'bad-point' | 'start-off-network' | 'target-off-network' | 'disconnected' | 'closed'} reason
 *   closed: there is a way or a street, but only over closed edges
 * @property {string} message
 * @property {Snap | null} [from]
 * @property {Snap | null} [to]
 * @property {Snap | null} [closest] where the search has found no way: the reachable place nearest to the target
 */

/**
 * @callback Closed whether an edge must not be used at all, whatever the detour
 * @param {object} edge  one of NavGraph.edges
 * @param {number} index its index there
 * @returns {boolean}
 */

export class NavGraph {
  /**
   * @param {{nodes: Array<[number, number]>, edges: Array<object>, components?: Array<object>, nodeComponent?: number[]}} graph
   * @param {{segments: Array<object>}} [roads] supplies street names, and the line of edges that have none of their own
   */
  constructor(graph, roads = { segments: [] }) {
    /** @type {string[]} contradictions in the data, one line each */
    this.problems = [];
    this.nodes = graph.nodes;
    const segments = new Map(roads.segments.map((s) => [s.id, s]));

    /** Edge i: {id, a, b, kind, seg: RoadSegment | null, name: {en, or} | null, line, cum, length, component} */
    this.edges = graph.edges.map((e) => this.#readEdge(e, segments));
    this.#connect();
    this.#findComponents(graph);
    this.#buildGrid();

    const n = this.nodes.length;
    this.cost = new Float64Array(n);
    this.via = new Int32Array(n); // edge by which a node was reached
    this.previous = new Int32Array(n);
    this.seen = new Int32Array(n);
    this.search = 0;
    this.heapKey = [];
    this.heapNode = [];
    /** @type {RouteFailure | null} why the last call of route() returned null */
    this.failure = null;
  }

  // --- construction -----------------------------------------------------------------------------------------

  #readEdge(e, segments) {
    const seg = e.seg == null ? null : (segments.get(e.seg) ?? null);
    if (e.seg != null && !seg) this.problems.push(`edge ${e.id}: unknown road segment ${e.seg}`);
    const pa = this.nodes[e.a];
    const pb = this.nodes[e.b];
    if (!pa || !pb) throw new Error(`NavGraph: edge ${e.id} refers to a node that does not exist`);
    let line = (e.line ?? seg?.line)?.map(([x, z]) => [x, z]);
    if (!line || line.length < 2) {
      this.problems.push(`edge ${e.id}: no geometry, using the straight line between its nodes`);
      line = [pa.slice(0, 2), pb.slice(0, 2)];
    }
    const gap = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
    // A segment may be drawn from b to a.
    if (gap(line[0], pa) + gap(line.at(-1), pb) > gap(line[0], pb) + gap(line.at(-1), pa)) line.reverse();
    const miss = Math.max(gap(line[0], pa), gap(line.at(-1), pb));
    if (miss > 0.05) this.problems.push(`edge ${e.id}: line ends ${miss.toFixed(2)} m away from its node`);
    // Ends exactly on the nodes: lengths then obey the triangle inequality, which A* relies on.
    line[0] = [pa[0], pa[1]];
    line[line.length - 1] = [pb[0], pb[1]];
    const cum = cumulative(line);
    const length = cum[cum.length - 1];
    if (Number.isFinite(e.len) && Math.abs(e.len - length) > 0.1 + length * 0.001) {
      this.problems.push(`edge ${e.id}: len ${e.len} but its line measures ${length.toFixed(2)}`);
    }
    const name = seg?.name && (seg.name.en || seg.name.or) ? { en: seg.name.en ?? null, or: seg.name.or ?? null } : null;
    return { id: e.id, a: e.a, b: e.b, kind: e.kind ?? 'street', seg, name, line, cum, length, component: 0 };
  }

  /** Adjacency in compressed form: the edges at node n are adjEdge[adjStart[n]] .. adjEdge[adjStart[n + 1] - 1]. */
  #connect() {
    const start = new Int32Array(this.nodes.length + 1);
    for (const { a, b } of this.edges) {
      start[a + 1]++;
      start[b + 1]++;
    }
    for (let n = 0; n < this.nodes.length; n++) start[n + 1] += start[n];
    const fill = start.slice();
    this.adjStart = start;
    this.adjEdge = new Int32Array(this.edges.length * 2);
    /** Node at the other end of the edge in the same position of adjEdge. */
    this.adjNode = new Int32Array(this.edges.length * 2);
    this.edges.forEach(({ a, b }, i) => {
      this.adjEdge[fill[a]] = i;
      this.adjNode[fill[a]++] = b;
      this.adjEdge[fill[b]] = i;
      this.adjNode[fill[b]++] = a;
    });
  }

  /** Nodes without an edge belong to no component (-1): nobody can get there. */
  #findComponents({ components: declared, nodeComponent: labels }) {
    const label = new Int32Array(this.nodes.length).fill(-1);
    const found = [];
    for (let seed = 0; seed < this.nodes.length; seed++) {
      if (label[seed] >= 0 || this.degree(seed) === 0) continue;
      const c = { nodes: 0, length: 0, seed };
      const queue = [seed];
      label[seed] = found.length;
      while (queue.length) {
        const n = queue.pop();
        c.nodes++;
        for (let k = this.adjStart[n]; k < this.adjStart[n + 1]; k++) {
          c.length += this.edges[this.adjEdge[k]].length / 2; // met once from each end
          const m = this.adjNode[k];
          if (label[m] < 0) {
            label[m] = found.length;
            queue.push(m);
          }
        }
      }
      found.push(c);
    }
    const order = found.map((_, i) => i).sort((p, q) => found[q].length - found[p].length || found[p].seed - found[q].seed);
    const rank = new Int32Array(found.length);
    order.forEach((old, i) => (rank[old] = i));
    /** Connected parts, longest first. @type {Array<{id: number, nodes: number, length: number}>} */
    this.components = order.map((old, id) => ({ id, nodes: found[old].nodes, length: found[old].length }));
    this.nodeComponent = label.map((old) => (old < 0 ? -1 : rank[old]));
    for (const e of this.edges) e.component = this.nodeComponent[e.a];
    if (declared && declared.length !== this.components.length) {
      this.problems.push(`graph declares ${declared.length} components, its edges form ${this.components.length}`);
    }
    // The numbers may differ between parts of the same length, but not which nodes belong together.
    const pairs = new Set(labels?.map((c, n) => `${c} ${this.nodeComponent[n]}`));
    if (labels && (labels.length !== this.nodes.length || pairs.size !== new Set(labels).size || pairs.size !== new Set(this.nodeComponent).size)) {
      this.problems.push('graph.nodeComponent does not agree with the edges');
    }
  }

  #buildGrid() {
    // One entry (edge, index of the piece) per straight piece of an edge.
    const pieces = [];
    let minX = Infinity;
    let minZ = Infinity;
    let maxX = -Infinity;
    let maxZ = -Infinity;
    this.edges.forEach((e, i) => {
      for (let k = 0; k + 1 < e.line.length; k++) pieces.push(i, k);
      for (const [x, z] of e.line) {
        minX = Math.min(minX, x);
        minZ = Math.min(minZ, z);
        maxX = Math.max(maxX, x);
        maxZ = Math.max(maxZ, z);
      }
    });
    this.pieces = Int32Array.from(pieces);
    this.gridX = minX;
    this.gridZ = minZ;
    this.nx = pieces.length ? Math.floor((maxX - minX) / CELL) + 1 : 0;
    this.nz = pieces.length ? Math.floor((maxZ - minZ) / CELL) + 1 : 0;
    /** @type {number[][]} */
    const cells = Array.from({ length: this.nx * this.nz }, () => []);
    for (let p = 0; p < pieces.length; p += 2) {
      const { line } = this.edges[pieces[p]];
      const [ax, az] = line[pieces[p + 1]];
      const [bx, bz] = line[pieces[p + 1] + 1];
      // Row by row, so that long diagonal pieces do not end up in every cell of their bounding box.
      const xAt = (z) => ax + (bx - ax) * Math.min(1, Math.max(0, (z - az) / (bz - az)));
      const j0 = Math.floor((Math.min(az, bz) - minZ) / CELL);
      const j1 = Math.floor((Math.max(az, bz) - minZ) / CELL);
      for (let j = j0; j <= j1; j++) {
        const xa = az === bz ? ax : xAt(minZ + j * CELL);
        const xb = az === bz ? bx : xAt(minZ + (j + 1) * CELL);
        const i0 = Math.max(0, Math.floor((Math.min(xa, xb) - 1e-6 - minX) / CELL));
        const i1 = Math.min(this.nx - 1, Math.floor((Math.max(xa, xb) + 1e-6 - minX) / CELL));
        for (let i = i0; i <= i1; i++) cells[j * this.nx + i].push(p);
      }
    }
    this.gridStart = new Int32Array(cells.length + 1);
    cells.forEach((list, c) => (this.gridStart[c + 1] = this.gridStart[c] + list.length));
    this.gridItems = Int32Array.from(cells.flat());
  }

  // --- the network as such (for pedestrians and traffic) ----------------------------------------------------

  /** Indices of the edges that meet at a node (a loop appears twice). */
  edgesAt(node) {
    return this.adjEdge.subarray(this.adjStart[node], this.adjStart[node + 1]);
  }

  degree(node) {
    return this.adjStart[node + 1] - this.adjStart[node];
  }

  otherEnd(edge, node) {
    const { a, b } = this.edges[edge];
    return node === a ? b : a;
  }

  /** Position and unit direction (towards node b) at a distance along an edge, clamped to its ends. */
  pointOnEdge(edge, along, out = { x: 0, z: 0, dx: 1, dz: 0 }) {
    const { line, cum } = this.edges[edge];
    return pointAt(line, cum, along, out);
  }

  // --- finding places ---------------------------------------------------------------------------------------

  /**
   * Nearest place on the network.
   * @param {{maxDist?: number, component?: number, accept?: (edge: object) => boolean, closed?: Closed}} [options]
   *   accept: only these edges; closed: none of these edges
   * @returns {Snap | null}
   */
  nearest(x, z, { maxDist = Infinity, component = -1, accept = null, closed = null } = {}) {
    if (this.nx === 0 || !Number.isFinite(x) || !Number.isFinite(z)) return null;
    const ci = Math.floor((x - this.gridX) / CELL);
    const cj = Math.floor((z - this.gridZ) / CELL);
    let best = maxDist * maxDist;
    let edge = -1;
    let along = 0;
    let px = 0;
    let pz = 0;
    const look = (i, j) => {
      if (i < 0 || j < 0 || i >= this.nx || j >= this.nz) return;
      const c = j * this.nx + i;
      for (let k = this.gridStart[c], end = this.gridStart[c + 1]; k < end; k++) {
        const p = this.gridItems[k];
        const e = this.edges[this.pieces[p]];
        if (component >= 0 && e.component !== component) continue;
        const q = this.pieces[p + 1];
        const a = e.line[q];
        const b = e.line[q + 1];
        const dx = b[0] - a[0];
        const dz = b[1] - a[1];
        const l2 = dx * dx + dz * dz;
        const t = l2 > 0 ? Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / l2)) : 0;
        const ex = a[0] + dx * t;
        const ez = a[1] + dz * t;
        const d2 = (x - ex) * (x - ex) + (z - ez) * (z - ez);
        if (d2 > best || (d2 === best && edge >= 0 && this.pieces[p] >= edge)) continue;
        if (accept !== null && !accept(e)) continue;
        if (closed !== null && closed(e, this.pieces[p])) continue;
        best = d2;
        edge = this.pieces[p];
        along = e.cum[q] + Math.sqrt(l2) * t;
        px = ex;
        pz = ez;
      }
    };
    // Square rings of cells around the point. Everything in ring r is at least r - 1 cells away.
    const first = Math.max(0, -ci, -cj, ci - this.nx + 1, cj - this.nz + 1);
    const last = Math.max(ci, cj, this.nx - 1 - ci, this.nz - 1 - cj);
    for (let r = first; r <= last; r++) {
      const away = Math.max(0, r - 1) * CELL;
      if (away * away > best) break;
      if (r === 0) look(ci, cj);
      else {
        for (let i = Math.max(0, ci - r); i <= Math.min(this.nx - 1, ci + r); i++) {
          look(i, cj - r);
          look(i, cj + r);
        }
        for (let j = Math.max(0, cj - r + 1); j <= Math.min(this.nz - 1, cj + r - 1); j++) {
          look(ci - r, j);
          look(ci + r, j);
        }
      }
    }
    if (edge < 0) return null;
    return { edge, along, x: px, z: pz, dist: Math.sqrt(best), component: this.edges[edge].component };
  }

  // --- routes -----------------------------------------------------------------------------------------------

  /**
   * Shortest walk between two places, or null; `failure` then says why.
   * @param {[number, number] | {x: number, z: number} | Snap} from
   * @param {[number, number] | {x: number, z: number} | Snap} to
   * @param {{maxSnap?: number, component?: number, weight?: (edge: object) => number, closed?: Closed}} [options]
   *   maxSnap: how far from the network a point may be, in metres (default 75); component: only use this connected part;
   *   weight: factor >= 1 on an edge's length, to make some streets less attractive; closed: edges on which the route may
   *   neither start nor end, nor pass, however long the way round is
   * @returns {Route | null}
   */
  route(from, to, options) {
    const result = this.findRoute(from, to, options);
    this.failure = result.ok ? null : result;
    return result.ok ? result.route : null;
  }

  /** Same as route(), but returns {ok: true, route} or a RouteFailure. */
  findRoute(from, to, { maxSnap = 75, component = -1, weight = null, closed = null } = {}) {
    if (this.edges.length === 0) return { ok: false, reason: 'empty-network', message: 'There is no walkable network.' };
    const start = this.#snap(from, maxSnap, component, closed);
    const goal = this.#snap(to, maxSnap, component, closed);
    if (start === undefined || goal === undefined) return { ok: false, reason: 'bad-point', message: 'Start and target need finite coordinates.' };
    const fail = (reason, message, extra) => ({ ok: false, reason, message, from: start, to: goal, ...extra });
    for (const [place, point, name] of [[start, from, 'start'], [goal, to, 'target']]) {
      if (place === null) {
        if (closed !== null && this.#snap(point, maxSnap, component, null) !== null) return fail('closed', `Every street within ${maxSnap} m of the ${name} is closed.`);
        return fail(`${name}-off-network`, `No walkable street within ${maxSnap} m of the ${name}.`);
      }
      // Only a Snap that the caller has brought along can be on a closed edge.
      if (closed !== null && closed(this.edges[place.edge], place.edge)) return fail('closed', `The street at the ${name} is closed.`);
    }
    const legs = this.#shortest(start, goal, weight, closed);
    if (legs !== null) return { ok: true, route: this.#build(start, goal, legs) };
    // The search has been everywhere one can get to from the start.
    const reached = ({ a, b }) => this.seen[a] === this.search || this.seen[b] === this.search;
    const closest = this.nearest(goal.x, goal.z, { accept: reached, closed });
    if (start.component === goal.component) return fail('closed', 'Every way to the target is closed.', { closest });
    return fail('disconnected', 'The target is on a part of the network that is not connected to the start.', { closest });
  }

  /** @returns {Snap | null | undefined} undefined for a point that is not a point */
  #snap(p, maxSnap, component, closed) {
    if (p && !Array.isArray(p) && Number.isInteger(p.edge)) return p;
    const [x, z] = Array.isArray(p) ? p : [p?.x, p?.z];
    if (!Number.isFinite(x) || !Number.isFinite(z)) return undefined;
    return this.nearest(x, z, { maxDist: maxSnap, component, closed });
  }

  /** A*. Returns the legs of the cheapest way from start to goal, or null if there is none. */
  #shortest(start, goal, weight, closed) {
    const { edges, nodes, cost, via, previous, seen, adjStart, adjEdge, adjNode } = this;
    const run = ++this.search;
    const factor = (e) => {
      const w = weight === null ? 1 : weight(e);
      if (!(w >= 1)) throw new Error('NavGraph: weight must be at least 1');
      return w;
    };
    this.heapKey.length = 0;
    this.heapNode.length = 0;
    const estimate = (n) => Math.hypot(nodes[n][0] - goal.x, nodes[n][1] - goal.z) * (1 - 1e-12);
    const reach = (n, c, edge, from) => {
      if (seen[n] === run && cost[n] <= c) return;
      seen[n] = run;
      cost[n] = c;
      via[n] = edge;
      previous[n] = from;
      this.#push(c + estimate(n), n);
    };

    const first = edges[start.edge];
    const last = edges[goal.edge];
    const w0 = factor(first);
    const w1 = factor(last);
    let best = Infinity;
    let end = -1; // node through which the goal edge is entered, -1: never leave the start edge
    let enterAtA = true;
    if (start.edge === goal.edge) best = Math.abs(goal.along - start.along) * w0;
    reach(first.a, start.along * w0, start.edge, -1);
    reach(first.b, (first.length - start.along) * w0, start.edge, -1);
    while (this.heapNode.length) {
      const key = this.heapKey[0];
      if (key >= best) break;
      const n = this.#pop();
      const c = cost[n];
      if (key > c + estimate(n)) continue; // a cheaper way here was handled already
      if (n === last.a && c + goal.along * w1 < best) {
        best = c + goal.along * w1;
        end = n;
        enterAtA = true;
      }
      if (n === last.b && c + (last.length - goal.along) * w1 < best) {
        best = c + (last.length - goal.along) * w1;
        end = n;
        enterAtA = false;
      }
      for (let k = adjStart[n]; k < adjStart[n + 1]; k++) {
        const e = edges[adjEdge[k]];
        if (closed !== null && closed(e, adjEdge[k])) continue;
        reach(adjNode[k], c + e.length * (weight === null ? 1 : factor(e)), adjEdge[k], n);
      }
    }

    if (best === Infinity) return null;
    if (end < 0) return [{ edge: start.edge, from: start.along, to: goal.along }];
    const legs = [{ edge: goal.edge, from: enterAtA ? 0 : last.length, to: goal.along }];
    let n = end;
    while (previous[n] >= 0) {
      const e = edges[via[n]];
      const forward = e.a === previous[n];
      legs.push({ edge: via[n], from: forward ? 0 : e.length, to: forward ? e.length : 0 });
      n = previous[n];
    }
    // Which end of the start edge was used? On a loop both ends are the same node, and the shorter side was taken.
    const toA = first.a === first.b ? start.along <= first.length - start.along : n === first.a;
    legs.push({ edge: start.edge, from: start.along, to: toA ? 0 : first.length });
    return legs.reverse();
  }

  #push(key, node) {
    const { heapKey, heapNode } = this;
    let i = heapNode.length;
    heapKey.push(key);
    heapNode.push(node);
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (heapKey[up] <= key) break;
      heapKey[i] = heapKey[up];
      heapNode[i] = heapNode[up];
      i = up;
    }
    heapKey[i] = key;
    heapNode[i] = node;
  }

  #pop() {
    const { heapKey, heapNode } = this;
    const top = heapNode[0];
    const key = heapKey.pop();
    const node = heapNode.pop();
    const size = heapNode.length;
    if (size > 0) {
      let i = 0;
      for (;;) {
        let child = 2 * i + 1;
        if (child >= size) break;
        if (child + 1 < size && heapKey[child + 1] < heapKey[child]) child++;
        if (heapKey[child] >= key) break;
        heapKey[i] = heapKey[child];
        heapNode[i] = heapNode[child];
        i = child;
      }
      heapKey[i] = key;
      heapNode[i] = node;
    }
    return top;
  }

  #build(from, to, legs) {
    const line = [[from.x, from.z]];
    const edges = [];
    let at = 0;
    for (const { edge, from: s, to: t } of legs) {
      if (Math.abs(t - s) < 1e-9) continue;
      const e = this.edges[edge];
      const forward = t > s;
      edges.push({ edge, id: e.id, forward, from: s, to: t, at });
      at += Math.abs(t - s);
      const inner = [];
      for (let k = 0; k < e.line.length; k++) {
        if (e.cum[k] > Math.min(s, t) + 1e-9 && e.cum[k] < Math.max(s, t) - 1e-9) inner.push(e.line[k]);
      }
      if (!forward) inner.reverse();
      const end = pointAt(e.line, e.cum, t, { x: 0, z: 0, dx: 0, dz: 0 });
      for (const p of [...inner, [end.x, end.z]]) {
        const q = line.at(-1);
        if (p[0] !== q[0] || p[1] !== q[1]) line.push([p[0], p[1]]);
      }
    }
    if (line.length === 1) line.push([to.x, to.z]);
    const cum = cumulative(line);
    return { line, cum, edges, length: cum[cum.length - 1], from, to };
  }

  /**
   * Where on a route is (x, z)? Give the last result's `along` as `after` to stay on the right pass of a route that
   * crosses or repeats itself; the search then covers `window` metres either side of it.
   * @returns {{along: number, remaining: number, offset: number, x: number, z: number, dx: number, dz: number}}
   *   offset: metres beside the route; dx, dz: unit direction of the route there
   */
  progress(route, x, z, after = null, window = 15) {
    const { line, cum } = route;
    const lo = after === null ? -Infinity : after - window;
    const hi = after === null ? Infinity : after + window;
    let best = Infinity;
    const out = { along: 0, remaining: route.length, offset: 0, x: line[0][0], z: line[0][1], dx: 1, dz: 0 };
    for (let k = 0; k + 1 < line.length; k++) {
      if (cum[k + 1] < lo) continue;
      if (cum[k] > hi) break;
      const len = cum[k + 1] - cum[k];
      if (len === 0) continue;
      const dx = (line[k + 1][0] - line[k][0]) / len;
      const dz = (line[k + 1][1] - line[k][1]) / len;
      const t = Math.min(len, Math.max(0, (x - line[k][0]) * dx + (z - line[k][1]) * dz));
      const px = line[k][0] + dx * t;
      const pz = line[k][1] + dz * t;
      const d = Math.hypot(x - px, z - pz);
      if (d < best) {
        best = d;
        Object.assign(out, { along: cum[k] + t, remaining: route.length - cum[k] - t, offset: d, x: px, z: pz, dx, dz });
      }
    }
    return out;
  }

  /** What to call the street of an edge. `or` is null where the data has no Odia name. */
  streetOf(edge) {
    const { name, kind } = this.edges[edge];
    return name ?? { en: UNNAMED[kind] ?? UNNAMED.street, or: null };
  }

  /**
   * Turn-by-turn directions.
   * @param {Route} route
   * @returns {Array<{type: 'depart' | 'turn' | 'continue' | 'arrive', turn: string, angle: number, at: number, length: number,
   *   x: number, z: number, bearing: number, street: {en: string | null, or: string | null}, named: boolean, text: string}>}
   *   at: metres from the start; length: metres until the next instruction; angle: degrees, positive to the right;
   *   bearing: compass direction in which to go on; text: English sentence
   */
  instructions(route) {
    const list = [];
    const { edges: legs, line, cum, length } = route;
    if (legs.length === 0) return list;
    const at = { x: 0, z: 0, dx: 1, dz: 0 };
    const direction = (from, to) => {
      const { x, z } = pointAt(line, cum, from, at);
      pointAt(line, cum, to, at);
      return bearing(at.x - x, at.z - z);
    };
    const add = (type, angle, where, heading, leg, text) => {
      pointAt(line, cum, where, at);
      const street = this.streetOf(leg.edge);
      const named = this.edges[leg.edge].name !== null;
      list.push({
        type,
        turn: turnName(angle),
        angle: Math.round(angle),
        at: where,
        length: 0,
        x: at.x,
        z: at.z,
        bearing: heading,
        street,
        named,
        text: text(street.en ?? street.or),
      });
    };

    const start = direction(0, Math.min(6, length));
    add('depart', 0, 0, start, legs[0], (street) => `Head ${COMPASS[Math.round(start / 45) % 8]} on ${street}`);
    for (let k = 1; k < legs.length; k++) {
      const before = this.edges[legs[k - 1].edge];
      const after = this.edges[legs[k].edge];
      if (isOpenGround(before.kind) && isOpenGround(after.kind)) continue; // no streets to turn into on a plaza or beach
      const here = legs[k].at;
      const next = k + 1 < legs.length ? legs[k + 1].at : length;
      const heading = direction(here, here + Math.min(6, next - here));
      const angle = ((heading - direction(here - Math.min(6, here - legs[k - 1].at), here) + 540) % 360) - 180;
      const sameStreet = before.name === null ? after.name === null : sameName(before.name, after.name);
      const junction = this.degree(legs[k].forward ? after.a : after.b) > 2;
      if (junction && turnName(angle) !== 'straight') {
        const verb = TURN_TEXT[turnName(angle)];
        add('turn', angle, here, heading, legs[k], (street) => `${verb} ${sameStreet && after.name ? 'to stay on' : 'onto'} ${street}`);
      } else if (!sameStreet) add('continue', angle, here, heading, legs[k], (street) => `Continue onto ${street}`);
    }
    list.forEach((item, k) => (item.length = (list[k + 1]?.at ?? length) - item.at));
    add('arrive', 0, length, direction(Math.max(0, length - 6), length), legs.at(-1), () => 'Arrive at the destination');
    return list;
  }
}

// --- helpers ------------------------------------------------------------------------------------------------

/** Distance from the first point for every point of a line. */
export function cumulative(line) {
  const cum = new Float64Array(line.length);
  for (let i = 1; i < line.length; i++) {
    const dx = line[i][0] - line[i - 1][0];
    const dz = line[i][1] - line[i - 1][1];
    cum[i] = cum[i - 1] + Math.sqrt(dx * dx + dz * dz);
  }
  return cum;
}

/** Position and unit direction at a distance along a line with known cumulative lengths, clamped to its ends. */
export function pointAt(line, cum, along, out) {
  let lo = 0;
  let hi = line.length - 2;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (cum[mid] <= along) lo = mid;
    else hi = mid - 1;
  }
  const len = cum[lo + 1] - cum[lo];
  const t = len > 0 ? Math.min(1, Math.max(0, (along - cum[lo]) / len)) : 0;
  const dx = line[lo + 1][0] - line[lo][0];
  const dz = line[lo + 1][1] - line[lo][1];
  out.x = line[lo][0] + dx * t;
  out.z = line[lo][1] + dz * t;
  if (len > 0) {
    out.dx = dx / len;
    out.dz = dz / len;
  }
  return out;
}

/** Compass bearing in degrees of a horizontal direction (x east, z south). */
const bearing = (dx, dz) => ((Math.atan2(dx, -dz) * 180) / Math.PI + 360) % 360;

const sameName = (p, q) => p !== null && q !== null && ((p.en !== null && p.en === q.en) || (p.or !== null && p.or === q.or));

function turnName(angle) {
  const size = Math.abs(angle);
  if (size < STRAIGHT) return 'straight';
  if (size > 165) return 'u-turn';
  const side = angle < 0 ? 'left' : 'right';
  if (size < 55) return `slight-${side}`;
  return size > 125 ? `sharp-${side}` : side;
}
