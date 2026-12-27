// Coarse levels of detail: a figure wrapped anew in a few tubes.
//
// Collapsing edges does not work below some 3,000 triangles: clothes lie over the body in thin layers, and a coarse layer
// cuts through the next. So head, trunk with skirt, arms, legs and feet are lofted again with few rows and columns whose
// vertices are found by shooting rays from outside onto the detailed figure. Each takes over place, colour and skin
// weights of what it hits first, so outline, colours and movement stay those of the detailed figure. A triangle belongs to one
// garment only, the one seen at its middle: the edge of a sleeve is an edge at any distance, not a blur from cloth into skin.

import { JOINT } from './skeleton.js';
import { clamp, lerp, transformPoint, vadd, vmad, vscale } from './mathx.js';
import { MATERIAL, REGION, SLOT, SkinnedMeshBuilder } from './skinned_mesh.js';

/**
 * @typedef {object} Plan what a figure wears, as far as the coarse levels need to know
 * @property {number | null} skirt    height of the lowest edge of cloth round both legs; null for trousers and a shirt
 * @property {number[]} edges         heights at which the colour of the trunk changes sharply
 * @property {number[]} cuffs         distances from the shoulder joint at which the colour of the arm changes
 * @property {number | null} hem      height of the lower edge of the trousers; null for bare legs
 */

/** Triangles of some regions, ready for rays. */
class Target {
  constructor(parts, regions) {
    this.parts = parts;
    this.triangles = [];
    parts.forEach((part, k) => {
      const { indices, regions: of, slots } = part;
      for (let i = 0; i < indices.length; i += 3) {
        const v = indices[i];
        const button = of[v] === REGION.TRUNK && slots[v] === SLOT.FIXED;
        if (regions.includes(of[v]) && !button) this.triangles.push([k, v, indices[i + 1], indices[i + 2]]);
      }
    });
    const { triangles } = this;
    this.data = new Float64Array(triangles.length * 9);
    triangles.forEach(([k, a, b, c], t) => {
      const p = parts[k].positions;
      for (let d = 0; d < 3; d++) {
        this.data[t * 9 + d] = p[a * 3 + d];
        this.data[t * 9 + 3 + d] = p[b * 3 + d] - p[a * 3 + d];
        this.data[t * 9 + 6 + d] = p[c * 3 + d] - p[a * 3 + d];
      }
    });
  }

  /** First thing hit by a ray; null when there is nothing within `reach`. */
  cast([ox, oy, oz], [dx, dy, dz], reach) {
    const { data } = this;
    let best = reach;
    let hit = -1;
    let bu = 0;
    let bv = 0;
    for (let t = 0, i = 0; i < data.length; t++, i += 9) {
      const e1x = data[i + 3];
      const e1y = data[i + 4];
      const e1z = data[i + 5];
      const e2x = data[i + 6];
      const e2y = data[i + 7];
      const e2z = data[i + 8];
      const px = dy * e2z - dz * e2y;
      const py = dz * e2x - dx * e2z;
      const pz = dx * e2y - dy * e2x;
      const det = e1x * px + e1y * py + e1z * pz;
      if (det > -1e-12 && det < 1e-12) continue;
      const inv = 1 / det;
      const tx = ox - data[i];
      const ty = oy - data[i + 1];
      const tz = oz - data[i + 2];
      const u = (tx * px + ty * py + tz * pz) * inv;
      if (u < -1e-6 || u > 1.000001) continue;
      const qx = ty * e1z - tz * e1y;
      const qy = tz * e1x - tx * e1z;
      const qz = tx * e1y - ty * e1x;
      const v = (dx * qx + dy * qy + dz * qz) * inv;
      if (v < -1e-6 || u + v > 1.000001) continue;
      const s = (e2x * qx + e2y * qy + e2z * qz) * inv;
      if (s > 0 && s < best) {
        best = s;
        hit = t;
        bu = u;
        bv = v;
      }
    }
    if (hit < 0) return null;
    const [k, a, b, c] = this.triangles[hit];
    const part = this.parts[k];
    const mix = [[a, 1 - bu - bv], [b, bu], [c, bv]];
    const tint = [0, 1, 2, 3].map((d) => mix.reduce((s, [v, w]) => s + part.tints[v * 4 + d] * w, 0) / 255);
    const main = mix.reduce((m, x) => (x[1] > m[1] ? x : m))[0];
    const weights = mix.flatMap(([v, w]) => [0, 1, 2, 3].map((d) => [part.skinIndices[v * 4 + d], (part.skinWeights[v * 4 + d] / 255) * w]));
    return { distance: best, shade: tint.slice(0, 3), ao: tint[3], slot: part.slots[main], weights };
  }
}

/** Give every triangle one colour slot, that of the target at its middle; corners with another one are doubled. */
function flatten(part, target) {
  const { positions, slots, indices } = part;
  const copies = []; // [vertex, slot, vertex whose shade it takes]
  const known = new Map();
  const n = slots.length;
  const out = new Uint32Array(indices.length);
  for (let i = 0; i < indices.length; i += 3) {
    const t = [indices[i], indices[i + 1], indices[i + 2]];
    out.set(t, i);
    const of = t.map((v) => slots[v]);
    if (of[0] === of[1] && of[1] === of[2]) continue;
    const [a, b, c] = t.map((v) => positions.subarray(v * 3, v * 3 + 3));
    const [ux, uy, uz, vx, vy, vz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2], c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const normal = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const l = Math.hypot(...normal) || 1;
    const outwards = vscale(normal, 1 / l);
    const middle = [0, 1, 2].map((d) => (a[d] + b[d] + c[d]) / 3);
    const seen = target.cast(vmad(middle, outwards, 0.05), vscale(outwards, -1), 0.13)?.slot;
    const slot = of.includes(seen) ? seen : of[0] === of[2] ? of[0] : of[1];
    const like = t[of.indexOf(slot)];
    t.forEach((v, k) => {
      if (of[k] === slot) return;
      const key = v * 16 + slot;
      if (!known.has(key)) {
        known.set(key, n + copies.length);
        copies.push([v, slot, like]);
      }
      out[i + k] = known.get(key);
    });
  }
  if (!copies.length) return part;
  const flat = { ...part, indices: out };
  for (const [key, size] of [['positions', 3], ['normals', 3], ['uvs', 2], ['tints', 4], ['skinIndices', 4], ['skinWeights', 4], ['slots', 1], ['charts', 1]]) {
    const from = part[key];
    if (!from) continue;
    const to = new from.constructor((n + copies.length) * size);
    to.set(from);
    copies.forEach(([v], c) => to.set(from.subarray(v * size, (v + 1) * size), (n + c) * size));
    flat[key] = to;
  }
  copies.forEach(([, slot, like], c) => {
    flat.slots[n + c] = slot;
    flat.tints.set(part.tints.subarray(like * 4, like * 4 + 3), (n + c) * 4);
  });
  return flat;
}

/**
 * A tube whose vertices lie where rays towards its axis meet the target.
 * @param {Array<{c: number[], x: number[], z: number[], reach?: number, inner?: number, at?: number[], paint?: number[], edge?: boolean}>} rows
 *   centre; directions of angle pi/2 and 0; how far out the rays start; `inner`: do not start further than this on the side
 *   x < 0; `at`: measure round this point and not round the centre; `paint`: take the colour from here; `edge`: narrow borders
 *   count in this row
 * @param {number[]} angles
 * @param {{first?: 'open' | 'point' | number[], last?: 'open' | 'point' | 'floor' | number[], slits?: boolean, borders?: boolean}} [ends]
 *   a point closes the tube there; `slits`: ignore what is seen through an opening; `borders`: false drops narrow borders
 */
function tube(done, target, rows, angles, { first = 'open', last = 'open', slits = false, borders = true } = {}) {
  const grid = rows.map(({ c, x, z, reach = 0.4, inner = Infinity, at = c, paint = null }) => angles.map((a) => {
    const d = vadd(vscale(x, Math.sin(a)), vscale(z, Math.cos(a)));
    const across = -Math.sin(a);
    const start = across > 1e-6 ? Math.min(reach, inner / across) : reach;
    const hit = target.cast(vmad(at, d, start), vscale(d, -1), start);
    if (!hit) return null;
    const colour = paint && target.cast(vmad(paint, d, start), vscale(d, -1), start);
    if (colour) Object.assign(hit, { slot: colour.slot, shade: colour.shade, ao: colour.ao });
    return { ...hit, r: start - hit.distance, d, c };
  }));
  if (slits) {
    for (const row of grid) {
      const sizes = row.map((cell) => cell?.r ?? 0);
      row.forEach((cell, k) => {
        const beside = Math.max(sizes[(k + 1) % row.length], sizes[(k + row.length - 1) % row.length]);
        if (cell && cell.r < 0.62 * beside) row[k] = null;
      });
    }
  }
  // Rays through a gap: take the neighbours' distance.
  grid.forEach((row, r) => row.forEach((cell, k) => {
    if (cell) return;
    const near = [row[(k + 1) % row.length], row[(k + row.length - 1) % row.length], grid[r - 1]?.[k], grid[r + 1]?.[k]].filter(Boolean);
    const donor = near[0] ?? row.find(Boolean) ?? grid.flat().find(Boolean);
    if (!donor) throw new Error('coarse: a tube that meets nothing');
    const { c, x, z } = rows[r];
    const list = near.length ? near : [donor];
    row[k] = { ...donor, c, d: vadd(vscale(x, Math.sin(angles[k])), vscale(z, Math.cos(angles[k]))), r: list.reduce((s, n) => s + n.r, 0) / list.length, guessed: true };
  }));
  const points = grid.map((row) => row.map(({ c, d, r }) => vmad(c, d, r)));
  const cells = grid.map((row) => row.slice());
  if (!borders) {
    // A border narrower than the rows are apart would show as blots.
    cells.forEach((row, r) => row.forEach((cell, k) => {
      if (cell.slot !== SLOT.ACCENT || rows[r].edge) return;
      const donor = [cells[r - 1]?.[k], row[(k + 1) % row.length], row[(k + row.length - 1) % row.length], cells[r + 1]?.[k]].find((q) => q && q.slot !== SLOT.ACCENT);
      if (donor) row[k] = { ...cell, slot: donor.slot, shade: donor.shade };
    }));
  }
  const middle = (r) => [0, 1, 2].map((d) => points[r].reduce((s, p) => s + p[d], 0) / points[r].length);
  const list = points.slice();
  const close = (end, r, add) => {
    if (end === 'open') return 0;
    const p = Array.isArray(end) ? end : middle(r);
    list[add](angles.map(() => p));
    const row = cells[add === 'unshift' ? 0 : cells.length - 1];
    cells[add](row.map((cell) => ({ ...cell, ao: cell.ao * (end === 'floor' ? 0.35 : 1) })));
    return 1;
  };
  const offset = close(first, 0, 'unshift');
  close(last, points.length - 1, 'push');
  const centreOf = (r) => rows[clamp(r - offset, 0, rows.length - 1)].c;
  const mb = new SkinnedMeshBuilder();
  mb.grid(list, {
    material: MATERIAL.cloth, closed: true, cavity: 0,
    slot: (r, k) => cells[r][k].slot, weights: (r, k) => cells[r][k].weights, shade: (r, k) => cells[r][k].shade, ao: (r, k) => cells[r][k].ao,
    outside: (p, r) => {
      const c = centreOf(r);
      return [p[0] - c[0], p[1] - c[1], p[2] - c[2]];
    },
  });
  done.push(...mb.build().map(({ regions, ...part }) => flatten(part, target)));
}

const even = (n) => Array.from({ length: n }, (_, k) => (2 * Math.PI * k) / n);
const both = (list) => [...list, ...list.slice().reverse().filter((a) => a > 1e-6 && a < Math.PI - 1e-6).map((a) => 2 * Math.PI - a)];
const X = [1, 0, 0];
const Y = [0, 1, 0];
const Z = [0, 0, 1];

/** Faces: columns close together in front. */
const FACE = both([0, 0.26, 0.64, 1.15, 1.75, 2.45, Math.PI]);

/**
 * @param {Array<import('./skinned_mesh.js').SkinnedPart & {regions: Uint8Array}>} parts detailed figure in the bind pose
 * @param {import('./form.js').Form} form
 * @param {import('./head.js').Head} head
 * @param {Plan} plan
 * @param {1 | 2 | 3} lod
 * @returns {import('./skinned_mesh.js').SkinnedPart[]} one part for each tube, together a little more than the budget
 */
export function coarseFigure(parts, form, head, plan, lod) {
  const { body, k } = form;
  const done = [];
  const fine = lod === 1;
  const least = lod === 3; // a figure some 25 pixels high
  const crotch = body.hip - 0.1 * k;
  const eps = 0.0015;

  // --- trunk and skirt
  const top = form.y(fine ? 1.1 : 1.05);
  let levels = (fine ? [1.1, 1.03, 0.985, 0.93, 0.83, 0.7, 0.55, 0.4, 0.22, 0.04] : least ? [1.0, 0.72, 0.2] : [1.05, 0.95, 0.72, 0.4, 0.06]).map((t) => ({ y: form.y(t) }));
  // The coarsest trunk ends at the hem of the shirt, and the legs begin there.
  const shirt = least && plan.skirt === null ? Math.min(...plan.edges.filter((y) => y > crotch && y < form.y(0.35))) : Infinity;
  const bottom = Number.isFinite(shirt) ? shirt + 0.004 : plan.skirt ?? crotch - 0.012 * k;
  const borderAbove = plan.edges.filter((y) => y < bottom + 0.12);
  if (plan.skirt === null) {
    if (!least) levels.push({ y: crotch + 0.03 * k });
  }
  else {
    const n = fine ? Math.max(2, Math.round((form.y(0.04) - bottom) / (0.15 * k))) : bottom < body.knee && !least ? 2 : 1;
    for (let i = 1; i < n; i++) levels.push({ y: lerp(form.y(0.05), bottom, i / n) });
  }
  const last = bottom + (plan.skirt === null ? 0 : 0.004);
  levels.push(fine && borderAbove.length ? { y: last, edge: true } : { y: last, paintAt: Math.max(last + 0.012, ...borderAbove.map((y) => y + 0.02)) });
  for (const y of plan.edges) {
    if (least || y < bottom + 0.01 || y > top - 0.02 || (!fine && (borderAbove.includes(y) || plan.skirt !== null))) continue;
    // Rows that are nearly there already give way to the edge.
    levels = levels.filter((q, i) => i === 0 || q.y === last || Math.abs(q.y - y) > 0.03 * k);
    levels.push({ y: y + eps, edge: true }, { y: y - eps, edge: true });
  }
  levels.sort((a, b) => b.y - a.y);
  const zOf = (y) => (y > body.hip ? form.curves.z(form.t(y)) * 0.8 : -0.004 * k);
  const trunk = new Target(parts, plan.skirt === null ? [REGION.TRUNK, REGION.COVER, REGION.LEG_L, REGION.LEG_R] : [REGION.TRUNK, REGION.COVER]);
  tube(done, trunk, levels.map(({ y, edge, paintAt }) => ({ c: [0, y, zOf(y)], x: X, z: Z, edge, paint: paintAt === undefined ? null : [0, paintAt, zOf(y)] })), even(fine ? 14 : least ? 5 : 8), {
    last: least ? 'open' : 'floor', slits: plan.skirt !== null, borders: false,
  });

  // --- head
  const s = head.shape.scale;
  const [, oy, oz] = head.origin;
  const headTarget = new Target(parts, [REGION.HEAD, REGION.COVER, REGION.TRUNK]);
  const ring = (y, z = 0.004) => ({ c: [0, oy + y * s, oz + z * s], x: X, z: Z, reach: 0.22 });
  const headRows = fine
    ? [[-0.092, -0.012], [-0.072, 0.006], [-0.052, 0.01], [-0.032, 0.01], [-0.012, 0.009], [0.009, 0.006], [0.028, 0.003], [0.05, 0], [0.081, -0.002], [0.101, -0.006], [0.125, -0.008]]
    : least ? [[-0.055, 0.006], [0.062, 0, 0.09]] : [[-0.076, 0.004], [-0.03, 0.008], [0.03, 0.002], [0.084, -0.002], [0.112, -0.004]];
  const collar = form.y(fine ? 1.06 : 1.0);
  const crown = headTarget.cast([0, oy + 0.4, oz - 0.008 * s], [0, -1, 0], 0.4);
  tube(done, headTarget, [{ ...ring(-0.115, -0.012), c: [0, collar, form.curves.z(1.06)] }, ...headRows.map(([y, z, paint]) => (paint === undefined ? ring(y, z) : { ...ring(y, z), paint: [0, oy + paint * s, oz + z * s] }))], fine ? FACE : even(least ? 4 : 6), {
    last: [0, oy + 0.4 - (crown?.distance ?? 0.4 - 0.13 * s), oz - 0.008 * s],
  });

  // --- arms
  const m = form.rig.bindWorld;
  for (const [side, sign, region] of [['l', 1, REGION.ARM_L], ['r', -1, REGION.ARM_R]]) {
    const { upperArm, foreArm, hand } = body;
    const wrist = upperArm + foreArm;
    let us = (fine ? [-0.03, 0.02, 0.1, 0.19].map((u) => u * k) : [-0.012 * k]);
    us.push(...(fine ? [upperArm - 0.02 * k, upperArm + 0.03 * k, upperArm + foreArm * 0.45] : [upperArm]), wrist - 0.01);
    if (fine) {
      for (const u of plan.cuffs) {
        us = us.filter((v) => Math.abs(v - u) > 0.035 * k);
        us.push(u - eps, u + eps);
      }
      us.sort((a, b) => a - b);
    }
    const target = new Target(parts, [region]);
    const along = (joint, u) => {
      const at = JOINT[`${joint}_${side}`] * 12;
      const axis = (c) => [m[at + c], m[at + 4 + c], m[at + 8 + c]];
      return { c: transformPoint(m, at, [0, -u, 0]), x: vscale(axis(0), sign), z: axis(2), reach: 0.14 };
    };
    const rows = us.map((u) => (u <= upperArm ? along('upperarm', u) : along('forearm', u - upperArm)));
    rows.push(...(fine ? [along('hand', hand * 0.3), along('fingers', 0), along('fingers', hand * 0.3)] : [along('fingers', hand * 0.12)]));
    // The shoulder closes inside the trunk, sloping up to the neck.
    const neck = [sign * 0.085 * k, form.y(0.985), form.curves.z(0.95)];
    const tip = transformPoint(m, JOINT[`fingers_${side}`] * 12, [0, -hand * 0.44, 0]);
    tube(done, target, rows, even(fine ? 6 : least ? 3 : 4), least ? {} : { first: neck, last: fine ? tip : 'point' });
  }

  // --- legs and feet
  for (const [side, sign, region] of [['l', 1, REGION.LEG_L], ['r', -1, REGION.LEG_R]]) {
    const target = new Target(parts, [region]);
    const above = Number.isFinite(shirt) ? shirt + 0.02 : plan.skirt === null ? crotch + 0.05 * k : plan.skirt + 0.05 * k;
    const x = sign * body.hipHalf;
    if (above > body.ankle + 0.12 * k) {
      const { hem } = plan;
      const low = hem !== null && hem < body.ankle + 0.02; // trousers down to the foot: no bare ankle in between
      const ys = [above];
      for (const y of fine ? [body.knee + 0.17 * k, body.knee + 0.045 * k, body.knee - 0.03 * k, body.knee - 0.12 * k, body.ankle + 0.1 * k] : [body.knee]) if (y < above - 0.03) ys.push(y);
      if (hem !== null && !low && hem < above - 0.02) {
        for (let i = ys.length - 1; i > 0; i--) if (Math.abs(ys[i] - hem) < 0.035 * k) ys.splice(i, 1);
        ys.push(hem + 0.006, hem - 0.006);
      }
      ys.push(low ? hem + 0.012 : body.ankle * 0.9);
      ys.sort((a, b) => b - a);
      const z = (y) => form.limb(y > body.knee ? 'thigh' : 'shin', 0.5)[2];
      const row = (y, at = y) => ({ c: [x, y, z(at)], x: [sign, 0, 0], z: Z, reach: 0.3, inner: Math.abs(x) - 0.001 });
      // At the hem a ray would meet the shoe that stands out under it.
      tube(done, target, ys.map((y) => (low && y === hem + 0.012 ? { ...row(y), at: [x, y + 0.05, z(y)] } : row(y))), even(fine ? 7 : least ? 3 : 4));
    }
    if (least) continue;
    const size = body.foot / 0.243;
    const zs = fine ? [-0.05, -0.03, 0.04, 0.11, 0.172] : [-0.045, 0.165];
    tube(done, target, zs.map((z) => ({ c: [x, (z > 0.1 ? 0.012 : 0.02) * size, z * size], x: [sign, 0, 0], z: Y, reach: z < 0.02 ? 0.06 : 0.09 })), even(fine ? 6 : 4).map((a) => a + (fine ? 0 : Math.PI / 4)), { first: 'point', last: 'point' });
  }
  return done;
}
