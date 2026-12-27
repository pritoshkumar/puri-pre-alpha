// Lines between plots, and between plots and the street, as straight pieces: marching squares over the labels of the survey.
//
// Nothing runs across the border of a tile. Both tiles find the same point on it, because they give the same labels to the
// lattice points of their common side, and each ends its line there.

import { closestOnSegment, simplifyLine } from '../shared/polygon.js';
import { KEEP, N, STREET, VACANT } from './survey.js';

/**
 * @typedef {object} Node place where three or more pieces of ground meet
 * @property {number} x @property {number} z @property {Border[]} borders @property {number[]} ways crossing points beside it
 * @typedef {object} Border
 * @property {Array<[number, number]>} points
 * @property {number} out label on the side (dz, -dx) of its direction; the street, if there is one
 * @property {number} in label on the other side
 * @property {Node | null} from  null at the border of the tile, and for closed lines
 * @property {Node | null} to
 * @property {boolean} closed
 */

/** Patches smaller than this many square metres join the ground beside them. */
const CRUMB = 16;
/** Ground without a house, with streets all round it, is an island of the street up to this size. */
const ISLE = 210;

/** Small patches make no plot of their own. Those that touch the border of the tile stay, their size is not known here. */
export function sweep(survey) {
  const { label } = survey;
  const open = (l) => l !== KEEP && l !== STREET;
  patches(label, true, CRUMB, (patch) => {
    const beside = new Map();
    for (const n of patch) for (const m of [n + 1, n - 1, n + N, n - N]) if (label[m] !== label[n] && open(label[m])) beside.set(label[m], (beside.get(label[m]) ?? 0) + 1);
    let [best, most] = [STREET, 0];
    for (const [l, count] of beside) if (count > most) [best, most] = [l, count];
    for (const n of patch) label[n] = best;
  });
  patches(label, false, ISLE, (patch) => {
    if (!patch.some((n) => label[n] >= 0)) for (const n of patch) label[n] = STREET;
  });
}

const seen = new Uint8Array(N * N);
const list = new Int32Array(N * N);
/**
 * Call `found` with every connected patch of open ground of at most `most` lattice points that does not touch the border of the
 * tile; `alike`: only points with the same label hang together.
 */
function patches(label, alike, most, found) {
  seen.fill(0);
  for (let start = 0; start < N * N; start++) {
    const own = label[start];
    if (seen[start] || own === KEEP || own === STREET) continue;
    let count = 1;
    let rim = false;
    list[0] = start;
    seen[start] = 1;
    for (let k = 0; k < count; k++) {
      const n = list[k];
      const i = n % N;
      if (i === 0 || i === N - 1 || n < N || n >= N * (N - 1)) rim = true;
      for (let w = 0; w < 4; w++) {
        const m = w === 0 ? n + 1 : w === 1 ? n - 1 : w === 2 ? n + N : n - N;
        if (m < 0 || m >= N * N || seen[m] || (w === 0 && i === N - 1) || (w === 1 && i === 0)) continue;
        const other = label[m];
        if (alike ? other !== own : other === KEEP || other === STREET) continue;
        seen[m] = 1;
        list[count++] = m;
      }
    }
    if (!rim && count <= most) found(Array.from(list.subarray(0, count)));
  }
}

/** @returns {{borders: Border[], nodes: Node[]}} */
export function bordersOf(survey) {
  const { label, x0, z0 } = survey;
  // Crossing points on the lattice lines, by number: lines to the east first, then lines to the south.
  const crossing = new Int32Array(2 * N * N).fill(-1);
  const X = [];
  const Z = [];
  // Where the line goes on from a crossing point: at most two ways, -1 for none.
  const one = [];
  const two = [];
  const edge = []; // -1 at nodes
  const link = (v, w) => {
    if (one[v] < 0) one[v] = w;
    else two[v] = w;
  };
  const cross = (i, j, south) => {
    const e = (south ? N * N : 0) + j * N + i;
    let v = crossing[e];
    if (v < 0) {
      const t = survey.between(i, j, south ? 0 : 1, south ? 1 : 0);
      v = crossing[e] = X.length;
      X.push(x0 + i + (south ? 0 : t));
      Z.push(z0 + j + (south ? t : 0));
      one.push(-1);
      two.push(-1);
      edge.push(e);
    }
    return v;
  };
  const differ = (a, b) => a !== b && !((a === STREET || a === KEEP) && (b === STREET || b === KEEP));
  const nodes = new Map();
  for (let j = 0; j < N - 1; j++) {
    for (let i = 0; i < N - 1; i++) {
      const n = j * N + i;
      const a = label[n];
      const b = label[n + 1];
      const c = label[n + N + 1];
      const d = label[n + N];
      if (a === b && b === c && c === d) continue;
      const found = [];
      if (differ(a, b)) found.push(cross(i, j, false));
      if (differ(b, c)) found.push(cross(i + 1, j, true));
      if (differ(d, c)) found.push(cross(i, j + 1, false));
      if (differ(a, d)) found.push(cross(i, j, true));
      if (found.length === 0) continue;
      const kinds = 1 + (b !== a) + (c !== a && c !== b) + (d !== a && d !== b && d !== c);
      if (kinds === 2 && found.length === 2) {
        link(found[0], found[1]);
        link(found[1], found[0]);
      } else if (kinds === 2) {
        // Opposite corners are alike: the ground of the first corner goes through.
        for (const [p, q] of [[0, 1], [2, 3]]) {
          link(found[p], found[q]);
          link(found[q], found[p]);
        }
      } else {
        const v = X.length;
        X.push(found.reduce((s, f) => s + X[f], 0) / found.length);
        Z.push(found.reduce((s, f) => s + Z[f], 0) / found.length);
        one.push(-1);
        two.push(-1);
        edge.push(-1);
        for (const f of found) link(f, v);
        nodes.set(v, { x: X[v], z: Z[v], borders: [], ways: found.slice() });
      }
    }
  }

  const borders = [];
  const done = new Uint8Array(X.length);
  const follow = (start, next) => {
    const path = [start, next];
    done[next] = 1;
    for (;;) {
      const v = path[path.length - 1];
      if (edge[v] < 0) break;
      const to = one[v] === path[path.length - 2] ? two[v] : one[v];
      if (to < 0) break;
      path.push(to);
      if (to === start) break;
      done[to] = 1;
    }
    return path;
  };
  const keep = (path) => {
    const at = path.length > 2 || !nodes.has(path[0]) ? path.findIndex((v) => !nodes.has(v)) : 1;
    const v = path[at];
    // Which label lies on which side, at a crossing point.
    const e = edge[v];
    const south = e >= N * N;
    const n = south ? e - N * N : e;
    const [p, q] = [path[Math.max(0, at - 1)], path[Math.min(path.length - 1, at + 1)]];
    const [dx, dz] = [X[q] - X[p], Z[q] - Z[p]];
    const first = south ? -1 : 0; // direction from the crossing to the first point of its lattice line
    const side = (south ? 0 : -1) * dz - first * dx > 0; // is the first point on the side (dz, -dx)?
    const other = n + (south ? N : 1);
    let [out, inside] = side ? [label[n], label[other]] : [label[other], label[n]];
    let line = path.map((w) => [X[w], Z[w]]);
    let [from, to] = [nodes.get(path[0]) ?? null, nodes.get(path[path.length - 1]) ?? null];
    if (inside === STREET || inside === KEEP) {
      line.reverse();
      [out, inside, from, to] = [inside, out, to, from];
    }
    const closed = path[0] === path[path.length - 1] && !from;
    const vacant = out <= VACANT || inside <= VACANT;
    line = sharpen(simplifyLine(line, out === STREET ? 0.14 : vacant ? 0.45 : 0.28));
    const border = { points: line, out, in: inside, from, to, closed };
    borders.push(border);
    from?.borders.push(border);
    if (to) to.borders.push(border);
  };
  for (const [v, { ways }] of nodes) for (const next of ways) if (!done[next]) keep(follow(v, next));
  // Lines that end at the border of the tile, then closed ones.
  for (const ends of [true, false]) for (let v = 0; v < X.length; v++) {
    if (done[v] || edge[v] < 0 || one[v] < 0 || two[v] < 0 !== ends) continue;
    done[v] = 1;
    keep(follow(v, one[v]));
  }
  return { borders, nodes: [...nodes.values()] };
}

/** The lattice cuts corners off; put them back where two long pieces meet over a short one. */
function sharpen(line) {
  const out = line.slice();
  for (let i = 1; i + 2 < out.length; i++) {
    const [a, b, c, d] = [out[i - 1], out[i], out[i + 1], out[i + 2]];
    if (Math.hypot(c[0] - b[0], c[1] - b[1]) > 1.6) continue;
    const [ux, uz, vx, vz] = [b[0] - a[0], b[1] - a[1], d[0] - c[0], d[1] - c[1]];
    if (Math.hypot(ux, uz) < 1.5 || Math.hypot(vx, vz) < 1.5) continue;
    const den = ux * vz - uz * vx;
    if (Math.abs(den) < 0.35 * Math.hypot(ux, uz) * Math.hypot(vx, vz)) continue;
    const t = ((c[0] - a[0]) * vz - (c[1] - a[1]) * vx) / den;
    const p = [a[0] + ux * t, a[1] + uz * t];
    if (t < 1 || closestOnSegment(p[0], p[1], b, c).dist > 1.2) continue;
    out.splice(i, 2, p);
  }
  return out;
}
