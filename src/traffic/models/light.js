// Baked light: which share of the light from sky and street still reaches a place on a vehicle. Written into the ambient
// visibility (tint alpha) of the finished parts, so that the underside, the wheel arches, the room below the seats and the
// inside under a hood are dark, whatever the builders say about the small hollows of their own part.
//
// The shape of level 1 is seen from forty directions as small depth maps, and all three levels ask the same maps: they get the
// same light and do not jump when one takes over from the other. The street below a vehicle lies in its shade as well and sends
// little light up. MODELLED: even sky, bright dry street, nothing else near.

import { cross, multiply, normalize, translation } from '../../shared/mesh_builder.js';
import { clamp, poseRig, rotationAbout, smooth } from '../form.js';

const PAIRS = 20; // directions over the upper half of the sphere, each looked at from both ends
const CELL = 0.028; // m in a depth map
const STEP = 0.04; // m in front of a surface from where one looks: small hollows are left to the builders
const NEAR = 0.012; // m
const EARTH = 0.8; // light from the open street against light from the sky
const REST = 0.045; // light that even the last corner gets from the parts around it
const FIELD = 0.08; // m in the map of the ground
const AROUND = 0.9; // m of ground round the vehicle

const AXES = Array.from({ length: PAIRS }, (_, i) => {
  const y = (i + 0.5) / PAIRS;
  const a = i * Math.PI * (3 - Math.sqrt(5));
  const r = Math.sqrt(1 - y * y);
  const d = [r * Math.cos(a), y, r * Math.sin(a)];
  const u = normalize(cross([0, 1, 0], d));
  return { d, u, v: cross(d, u) };
});

/** Light passes through these. */
const CLEAR = new Set(['glass_clear', 'leaf', 'frond', 'grit']);
/** The axes as plain numbers: d, u, v. */
const BASIS = Float64Array.from(AXES.flatMap(({ d, u, v }) => [...d, ...u, ...v]));

/** What stands in the way of the light around a vehicle. */
export class Surround {
  /** @param {import('../../shared/mesh_builder.js').MeshPart[]} parts the whole vehicle at rest, a coarse level is enough */
  constructor(parts) {
    const solid = parts.filter((p) => !CLEAR.has(p.material));
    this.maps = AXES.map((axis) => depths(solid, axis));
    this.field = null;
    this.#earth(solid);
  }

  /** How bright the street is round and below the vehicle: the sun reaches it only where much of the sky is open. */
  #earth(parts) {
    const box = [Infinity, Infinity, -Infinity, -Infinity];
    for (const { positions } of parts) {
      for (let i = 0; i < positions.length; i += 3) {
        box[0] = Math.min(box[0], positions[i]);
        box[1] = Math.min(box[1], positions[i + 2]);
        box[2] = Math.max(box[2], positions[i]);
        box[3] = Math.max(box[3], positions[i + 2]);
      }
    }
    this.x0 = box[0] - AROUND;
    this.z0 = box[1] - AROUND;
    this.nx = Math.ceil((box[2] + AROUND - this.x0) / FIELD) + 1;
    this.nz = Math.ceil((box[3] + AROUND - this.z0) / FIELD) + 1;
    const field = new Float32Array(this.nx * this.nz);
    for (let j = 0; j < this.nz; j++) for (let i = 0; i < this.nx; i++) {
      const sky = this.at(this.x0 + i * FIELD, 0.01, this.z0 + j * FIELD, 0, 1, 0);
      field[j * this.nx + i] = 0.2 * sky + 0.8 * smooth((sky - 0.25) / 0.65);
    }
    this.field = field;
  }

  /** Light at a point of a surface that faces (nx, ny, nz), against the same surface in the open. */
  at(px, py, pz, nx, ny, nz) {
    const { maps, field } = this;
    const x = px + nx * STEP;
    const y = py + ny * STEP;
    const z = pz + nz * STEP;
    let sum = 0;
    let all = 0;
    for (let k = 0, o = 0; k < PAIRS; k++, o += 9) {
      const dx = BASIS[o];
      const dy = BASIS[o + 1];
      const dz = BASIS[o + 2];
      const c = nx * dx + ny * dy + nz * dz;
      const up = c > 0;
      const weight = up ? c : -c * EARTH;
      if (weight < 0.02) continue;
      all += weight;
      const m = maps[k];
      const w = m.w;
      const s = (x * BASIS[o + 3] + y * BASIS[o + 4] + z * BASIS[o + 5] - m.u0) / CELL;
      const t = (x * BASIS[o + 6] + y * BASIS[o + 7] + z * BASIS[o + 8] - m.v0) / CELL;
      const own = x * dx + y * dy + z * dz;
      if (up) {
        // Two places a little apart soften the steps between the cells.
        const { hi } = m;
        let open = 0.5;
        if (s >= 1 && t >= 1 && s < w - 1 && t < m.h - 1) open = (hi[((t - 0.3) | 0) * w + ((s + 0.3) | 0)] <= own + NEAR ? 0.25 : 0) + (hi[((t + 0.3) | 0) * w + ((s - 0.3) | 0)] <= own + NEAR ? 0.25 : 0);
        sum += 2 * weight * open;
        continue;
      }
      const { lo } = m;
      let open = 0.5;
      if (s >= 1 && t >= 1 && s < w - 1 && t < m.h - 1) open = (lo[((t - 0.3) | 0) * w + ((s + 0.3) | 0)] >= own - NEAR ? 0.25 : 0) + (lo[((t + 0.3) | 0) * w + ((s - 0.3) | 0)] >= own - NEAR ? 0.25 : 0);
      if (open === 0) continue;
      const far = y > 0 ? y / dy : 0;
      const i = Math.round((x - dx * far - this.x0) / FIELD);
      const j = Math.round((z - dz * far - this.z0) / FIELD);
      sum += 2 * weight * open * (field === null || i < 0 || j < 0 || i >= this.nx || j >= this.nz ? 1 : field[j * this.nx + i]);
    }
    return REST + (1 - REST) * (sum / all);
  }
}

/** Depths along both ends of an axis. `hi`: how far up it the last thing lies, `lo`: how far down. */
function depths(parts, { d, u, v }) {
  const flat = parts.map(({ positions, indices }) => {
    const n = positions.length / 3;
    const [U, V, D] = [new Float32Array(n), new Float32Array(n), new Float32Array(n)];
    for (let i = 0; i < n; i++) {
      const x = positions[i * 3];
      const y = positions[i * 3 + 1];
      const z = positions[i * 3 + 2];
      U[i] = x * u[0] + y * u[1] + z * u[2];
      V[i] = x * v[0] + y * v[1] + z * v[2];
      D[i] = x * d[0] + y * d[1] + z * d[2];
    }
    return { U, V, D, indices };
  });
  let [u0, v0, u1, v1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { U, V } of flat) {
    for (let i = 0; i < U.length; i++) {
      if (U[i] < u0) u0 = U[i];
      if (U[i] > u1) u1 = U[i];
      if (V[i] < v0) v0 = V[i];
      if (V[i] > v1) v1 = V[i];
    }
  }
  u0 -= CELL * 1.5;
  v0 -= CELL * 1.5;
  const w = Math.ceil((u1 - u0) / CELL) + 2;
  const h = Math.ceil((v1 - v0) / CELL) + 2;
  const hi = new Float32Array(w * h).fill(-Infinity);
  const lo = new Float32Array(w * h).fill(Infinity);
  for (const { U, V, D, indices } of flat) {
    for (let i = 0; i < indices.length; i += 3) {
      const [a, b, c] = [indices[i], indices[i + 1], indices[i + 2]];
      const [ax, ay] = [(U[a] - u0) / CELL - 0.5, (V[a] - v0) / CELL - 0.5];
      const [bx, by] = [(U[b] - u0) / CELL - 0.5, (V[b] - v0) / CELL - 0.5];
      const [cx, cy] = [(U[c] - u0) / CELL - 0.5, (V[c] - v0) / CELL - 0.5];
      const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      if (Math.abs(area) < 1e-6) continue;
      const y0 = Math.ceil(Math.min(ay, by, cy)) | 0;
      const y1 = Math.floor(Math.max(ay, by, cy)) | 0;
      const k = 1 / area;
      // Shares of the corners a and b and the depth change evenly along a row: the row starts and ends where a share runs out.
      const pStep = (by - cy) * k;
      const qStep = (cy - ay) * k;
      const rStep = -pStep - qStep;
      const step = pStep * D[a] + qStep * D[b] + rStep * D[c];
      for (let y = y0; y <= y1; y++) {
        const p = (bx * (cy - y) - (by - y) * cx) * k;
        const q = (cx * (ay - y) - (cy - y) * ax) * k;
        const r = 1 - p - q;
        let from = 0;
        let to = w - 1;
        if (pStep > 0) from = Math.max(from, -p / pStep);
        else if (pStep < 0) to = Math.min(to, -p / pStep);
        if (qStep > 0) from = Math.max(from, -q / qStep);
        else if (qStep < 0) to = Math.min(to, -q / qStep);
        if (rStep > 0) from = Math.max(from, -r / rStep);
        else if (rStep < 0) to = Math.min(to, -r / rStep);
        const x0 = Math.ceil(from - 1e-7) | 0;
        const x1 = Math.floor(to + 1e-7) | 0;
        const start = p * D[a] + q * D[b] + r * D[c];
        for (let x = x0, at = y * w + x0; x <= x1; x++, at++) {
          const z = start + step * x;
          if (z > hi[at]) hi[at] = z;
          if (z < lo[at]) lo[at] = z;
        }
      }
    }
  }
  return { hi, lo, w, h, u0, v0 };
}

/** Light for every corner of these parts, drawn with each of the given matrices in turn: the mean of all of them. */
function shine(parts, matrices, surround) {
  for (const { positions, normals, tints, indices } of parts) {
    // Looked at from a little inside the faces round a corner: the corner itself may be stuck in the next part.
    const inner = new Float32Array(positions.length);
    const count = new Uint16Array(positions.length / 3);
    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i] * 3;
      const b = indices[i + 1] * 3;
      const c = indices[i + 2] * 3;
      for (let k = 0; k < 3; k++) {
        const middle = (positions[a + k] + positions[b + k] + positions[c + k]) / 3;
        inner[a + k] += middle;
        inner[b + k] += middle;
        inner[c + k] += middle;
      }
      count[a / 3]++;
      count[b / 3]++;
      count[c / 3]++;
    }
    for (let i = 0; i < count.length; i++) {
      if (!count[i]) continue;
      const q = i * 3;
      const x = positions[q] * 0.72 + (inner[q] / count[i]) * 0.28;
      const y = positions[q + 1] * 0.72 + (inner[q + 1] / count[i]) * 0.28;
      const z = positions[q + 2] * 0.72 + (inner[q + 2] / count[i]) * 0.28;
      const nx = normals[q];
      const ny = normals[q + 1];
      const nz = normals[q + 2];
      let sum = 0;
      for (const m of matrices) {
        sum += surround.at(
          m[0] * x + m[1] * y + m[2] * z + m[3], m[4] * x + m[5] * y + m[6] * z + m[7], m[8] * x + m[9] * y + m[10] * z + m[11],
          m[0] * nx + m[1] * ny + m[2] * nz, m[4] * nx + m[5] * ny + m[6] * nz, m[8] * nx + m[9] * ny + m[10] * nz,
        );
      }
      // What a builder has darkened by hand counts by less than half: most of it meant the same shade.
      tints[i * 4 + 3] = Math.round(255 * clamp((sum / matrices.length) * (tints[i * 4 + 3] / 255) ** 0.4, 0, 1));
    }
  }
}

const HERE = translation(0, 0, 0);
/** A place on a wheel is above the axle as long as below it: two opposite positions stand for a whole turn. */
const TURNS = [0, Math.PI];
const ROLLS = new Set(['front', 'rear', 'crank']);

/** Bake the light into a rig that has just been built. What rolls gets the same light all round. */
export function light(rig, surround) {
  shine(rig.body, [HERE], surround);
  const rest = poseRig(rig);
  rig.nodes.forEach((node, i) => shine(node.parts, ROLLS.has(node.drive) ? TURNS.map((a) => multiply(rest[i], rotationAbout(node.axis, a))) : [rest[i]], surround));
  return rig;
}
