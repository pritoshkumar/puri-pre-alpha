// Clothes as geometry of their own: every garment has ease over the body, folds, a hem with thickness and a dark inside,
// and skin weights that suit how it hangs. How the pieces are worn follows docs/references/people.md.
//
// Angles round the trunk and round skirts: 0 = front, pi/2 = the character's left, pi = back.

import { JOINT } from './skeleton.js';
import { DEG, clamp, lerp, openCurve, smoothstep, vadd, vcross, vlen, vlerp, vmad, vnorm, vscale, vsub } from './mathx.js';
import { setIn } from './shoulder.js';
import { MATERIAL, REGION, SKIN, SLOT } from './skinned_mesh.js';

const TAU = Math.PI * 2;
const signOf = (side) => (side === 'l' ? 1 : -1);
const wrapAngle = (a) => ((((a + Math.PI) % TAU) + TAU) % TAU) - Math.PI;

/** Low folds that wander round a garment: a few sines with phases from the wearer's random stream. */
export function folds(rng, amplitude, waves = [5, 8, 13]) {
  const parts = waves.map((n, i) => ({ n, a: 1 / (i + 1), p: rng.range(0, TAU), drift: rng.range(-5, 5) }));
  const total = parts.reduce((s, w) => s + w.a, 0);
  return (angle, y) => (amplitude * parts.reduce((s, w) => s + w.a * Math.sin(w.n * angle + w.p + w.drift * y), 0)) / total;
}

/**
 * Along which diagonal a quad between two rows and two columns of cloth is split, seen from (r0, c0): always the same one, also
 * for the edge that is turned in behind it, or that would come through where the cloth is bent.
 */
function splitOf(outer, r0, r1, c0, c1) {
  if (r0 === r1 || c0 === c1) return undefined;
  const at = (r, c) => outer[r][c % outer[0].length];
  const d = Math.hypot(...vsub(at(r0, c0), at(r1, c1))) - Math.hypot(...vsub(at(r1, c0), at(r0, c1)));
  return Math.abs(d) > 1e-6 ? d < 0 : r1 > r0 === c1 > c0;
}

/**
 * Turn the last row of a tube inwards: the edge gets a thickness and one sees a little of the dark inside.
 * @returns {{rows: number[][][], lining: number}} lining: index of the first added row
 */
function hem(rows, thickness = 0.004, depth = 0.04) {
  const last = rows.at(-1);
  const middle = (row) => [0, 1, 2].map((d) => row.reduce((s, p) => s + p[d], 0) / row.length);
  const inside = (row, f) => {
    const c = middle(row);
    return row.map((p) => vmad(p, vnorm(vsub(c, p)), f));
  };
  // The inside follows the outside upwards.
  const up = last.map((p, k) => {
    let left = depth;
    let at = p;
    for (let r = rows.length - 2; r >= 0; r--) {
      const next = rows[r][k];
      const d = Math.hypot(...vsub(next, at));
      if (d >= left) return vlerp(at, next, left / d);
      left -= d;
      at = next;
    }
    return at;
  });
  return { rows: [...rows, inside(last, thickness), inside(up, thickness * 2.2)], lining: rows.length };
}

/**
 * Thin cloth with its edges turned in: one face, seen from both sides (the material is two-sided), and a rim on the inside along
 * the sides and the free ends. Half the triangles of sheet(), and no inner face that could come through.
 * @param {number[][][]} outer
 * @param {object} o  like those of sheet(); out: direction away from the body
 * @param {number[][][]} [o.normals]  of the cloth, where the grid alone does not know how it goes on beyond its edge
 * @param {boolean} [o.start]  the first row is a free end too
 * @param {boolean} [o.end]    turn in the last row; not where legs move the cloth, that would push the inside through it
 */
function veil(mb, outer, { slot, weights, shade = 1, ao = 1, out, thickness = 0.0035, cavity = 1, crosswise = false, start = false, end = true, normals = null }) {
  const n = outer.length;
  const m = outer[0].length;
  const get = (v, r, c, p) => (typeof v === 'function' ? v(r, c, p) : v);
  const inwards = (r, c) => vmad(outer[r][c], vnorm(out(outer[r][c], r, c)), -thickness);
  // Columns: rim, the cloth, rim. Rows: the turned edge, the cloth, the turned edge.
  const first = start ? 2 : 0;
  const column = (c) => (c < 2 ? 1 - c : c < m + 2 ? c - 2 : 2 * m + 1 - c);
  const row = (r) => (r < first ? 1 - r : r < n + first ? r - first : 2 * n - 1 - (r - first));
  const inner = (r, c) => r < first || r >= n + first || c < 2 || c >= m + 2;
  const rows = Array.from({ length: n + first + (end ? 2 : 0) }, (_, r) => Array.from({ length: m + 4 }, (_, c) => (inner(r, c) ? inwards(row(r), column(c)) : outer[row(r)][column(c)])));
  const dark = (r, c) => (inner(r, c) ? 0.7 : 1);
  mb.grid(rows, {
    material: MATERIAL.cloth, cavity, crosswise,
    split: (r, c) => splitOf(outer, row(r), row(r + 1), column(c), column(c + 1)),
    normal: normals ? (r, c) => (inner(r, c) ? null : normals[row(r)][column(c)]) : undefined,
    outside: (p, r, c) => (inner(r, c) || c === m + 1 || r === n + first - 1 ? [0, 0, 0] : out(p, row(r), column(c))),
    slot: (r, c) => get(slot, row(r), column(c)),
    weights: (r, c) => weights(outer[row(r)][column(c)], row(r), column(c)),
    shade: (r, c) => get(shade, row(r), column(c), outer[row(r)][column(c)]) * dark(r, c),
    ao: (r, c) => get(ao, row(r), column(c), outer[row(r)][column(c)]) * dark(r, c),
  });
}

/**
 * A piece of cloth with two faces and closed edges.
 * @param {number[][][]} outer          grid of the visible face
 * @param {object} o  like the options of SkinnedMeshBuilder.grid, but rows and columns are those of `outer`
 * @param {(p: number[], row: number) => number[]} o.out  direction away from the body
 * @param {number} [o.thickness]
 * @param {number} [o.back]             brightness of the hidden face relative to the visible one
 * @param {boolean} [o.attached]        the first row continues another piece: no edge there
 */
export function sheet(mb, outer, { material = MATERIAL.cloth, slot, weights, shade = 1, ao = 1, out, thickness = 0.004, back = 0.7, cavity = 1, attached = false, crosswise = false }) {
  const n = outer.length;
  const m = outer[0].length;
  const get = (v, r, c, p) => (typeof v === 'function' ? v(r, c, p) : v);
  const inwards = (p, r) => vmad(p, vnorm(out(p, r)), -thickness);
  const loop = (row, r) => [...row, ...[...row].reverse().map((p) => inwards(p, r))];
  const flat = (row, r) => {
    const middle = row.map((p) => vmad(p, vnorm(out(p, r)), -thickness / 2));
    return [...middle, ...[...middle].reverse()];
  };
  const rows = [...outer.map(loop), flat(outer[n - 1], n - 1)];
  if (!attached) rows.unshift(flat(outer[0], 0));
  const from = (r) => clamp(attached ? r : r - 1, 0, n - 1);
  const column = (c) => (c < m ? c : 2 * m - 1 - c);
  mb.grid(rows, {
    material, closed: true, cavity, crosswise,
    outside: (p, r, c) => (c === m - 1 || c === 2 * m - 1 ? [0, 0, 0] : vscale(vnorm(out(p, from(r))), c < m ? 1 : -1)),
    slot: (r, c) => get(slot, from(r), column(c)),
    weights: (r, c) => weights(outer[from(r)][column(c)], from(r), column(c)),
    shade: (r, c) => get(shade, from(r), column(c), outer[from(r)][column(c)]) * (c < m ? 1 : back),
    ao: (r, c) => get(ao, from(r), column(c), outer[from(r)][column(c)]) * (c < m ? 1 : 0.45),
  });
}

/** Normals of a tube whose rows go downwards round the body, by row and column. */
function tubeNormals(rows) {
  const m = rows[0].length;
  const sums = rows.map((row) => row.map(() => [0, 0, 0]));
  for (let r = 0; r + 1 < rows.length; r++) for (let c = 0; c < m; c++) {
    const d = (c + 1) % m;
    const n = vcross(vsub(rows[r + 1][c], rows[r][d]), vsub(rows[r + 1][d], rows[r][c]));
    for (const [i, k] of [[r, c], [r, d], [r + 1, c], [r + 1, d]]) sums[i][k] = vadd(sums[i][k], n);
  }
  return sums.map((row) => row.map((n) => vnorm(n)));
}

// The turned edge itself is as light as the outside: fewer triangles may make it part of that.
const linedShade = (lining, shade) => (r, k, p) => (r > lining ? 0.55 : r === lining ? 0.9 : typeof shade === 'function' ? shade(r, k, p) : shade);
const linedAo = (lining, ao) => (r, k, p) => (r === lining ? 0.8 : r > lining ? 0.15 : typeof ao === 'function' ? ao(r, k, p) : ao);

const angles = (n) => Array.from({ length: n }, (_, k) => (TAU * k) / n);

/** Neckline: trunk station as a function of direction. */
const neckline = (front, side, back) => {
  const curve = openCurve([[0, front], [0.9, lerp(front, side, 0.55)], [Math.PI / 2, side], [2.3, lerp(side, back, 0.75)], [Math.PI, back]]);
  return (a) => curve(Math.abs(wrapAngle(a)));
};
const NECKS = { shirt: neckline(0.915, 1.02, 1.035), tee: neckline(0.93, 1.0, 1.02), band: neckline(0.95, 1.03, 1.045), round: neckline(0.87, 0.985, 0.985), blouse: neckline(0.83, 1.0, 0.86) };

/**
 * Trunk part of any upper garment, from the neckline down.
 * @param {object} o
 * @param {(a: number) => number} o.neck      neckline as a trunk station
 * @param {number[]} o.stations               trunk stations of the rows below the chest, downwards
 * @param {(t: number, a: number) => number} o.ease
 */
function bodice(form, columns, { neck, stations, ease, fold, list = angles(columns), sink = [0.006, 0.0035] }) {
  const upper = [0, 0.12, 0.26, 0.42, 0.6, 0.8];
  const join = 0.7;
  const off = offTrunk(form, ease, fold);
  const at = (t, a) => form.trunk(form.y(t), a, off(t, a));
  return [
    // Its edge lies deep under the band or collar, so that it does not come through where fewer triangles cut a corner.
    ...upper.map((s, r) => list.map((a) => {
      const t = lerp(neck(a), join, s);
      return form.trunk(form.y(t), a, off(t, a) - (sink[r] ?? 0) * form.k);
    })),
    ...[join, ...stations].map((t) => list.map((a) => at(t, a))),
  ];
}

/** How far the bodice of a garment is off the body: at a station of the trunk, in a direction. */
const offTrunk = (form, ease, fold) => (t, a) => ease(t, a) + (fold ? fold(a, form.y(t)) * smoothstep(0.95, 0.6, t) : 0);

/** Under the arms and in the folds a garment is darker. */
const bodiceAo = (form) => (r, k, p) => {
  const t = form.t(p[1]);
  const side = Math.abs(p[0]) / form.curves.w(t);
  // Cloth spans the front of the shoulder; it is dark below that, between arm and trunk.
  const armpit = Math.exp(-(((t - 0.65) / (t > 0.65 ? 0.07 : 0.17)) ** 2)) * smoothstep(0.82, 1.02, side);
  return 1 - 0.4 * armpit;
};

/** @param {(t: number, a: number) => number} off  the bodice it is set into (offTrunk) */
function sleeve(mb, form, side, { off, end, ease, columns = 16, slot, shade = 1, cuff = 0, gather = 0, fold = null, border = 0 }) {
  const { upperArm, foreArm } = form.body;
  const k = form.k;
  const stops = [Math.min(0.105 * k, end * 0.6)];
  const push = (v) => {
    if (v > stops.at(-1) + 0.012 && v < end - 0.008) stops.push(v);
  };
  push(0.165 * k);
  for (const f of [-0.055, -0.022, 0.012, 0.045, 0.085]) push(upperArm + f * k);
  for (const f of [0.55, 0.72, 0.86]) push(upperArm + foreArm * f);
  if (cuff > 0 && end - cuff > stops.at(-1)) stops.push(end - cuff - 0.006, end - cuff);
  if (border > 0) stops.push(end - border, end - border);
  stops.push(end);
  const looseness = (u) => {
    const t = clamp(u / Math.max(end, 0.05), 0, 1);
    const cap = lerp(0.35, 1, smoothstep(-0.05 * k, 0.07 * k, u));
    return (typeof ease === 'function' ? ease(t) : ease) * cap - (cuff > 0 && u > end - cuff - 0.003 ? gather : 0);
  };
  const elbow = (u, a) => {
    // Cloth bunches in the bend of the elbow.
    const d = (u - upperArm) / (0.05 * k);
    return Math.exp(-d * d) * 0.004 * Math.cos((u - upperArm) * 95) * smoothstep(-0.3, 0.8, Math.cos(a)) * (end > upperArm ? 1 : 0);
  };
  const ring = (u) => form.armRing(side, u, columns, (a) => looseness(u) + elbow(u, a) + (fold ? fold(a, u) * smoothstep(0, 0.08, u) : 0));
  const shoulder = setIn(form, side, { columns, to: stops[0], off, ring });
  const n = shoulder.length - 1; // its last row is the first of the tube
  const { rows, lining } = hem([...shoulder.map((row) => row.points), ...stops.slice(1).map(ring)], 0.003, 0.04);
  const alongTube = (r) => stops[clamp(r - n, 0, stops.length - 1)];
  const bodyAo = bodiceAo(form);
  mb.inRegion(side === 'l' ? REGION.ARM_L : REGION.ARM_R, () => mb.grid(rows, {
    material: MATERIAL.cloth,
    slot: (r) => (border > 0 && r >= lining - 2 && r < lining ? SLOT.ACCENT : slot),
    closed: true, cavity: 0.4,
    normal: (r, c) => shoulder[r]?.normals[c],
    weights: (r, c, p) => {
      if (r >= n) return form.armWeights(side, alongTube(r));
      const { u, arm } = shoulder[r];
      return [...form.trunkWeights(p).map(([j, w]) => [j, w * (1 - arm[c])]), ...form.armWeights(side, u).map(([j, w]) => [j, w * arm[c]])];
    },
    shade: linedShade(lining, shade),
    ao: linedAo(lining, (r, c, p) => {
      const inside = smoothstep(-0.35, -0.85, Math.sin((TAU * c) / columns));
      if (r < n) return lerp(bodyAo(r, c, p), 1 - 0.32 * inside, shoulder[r].s);
      return 1 - lerp(0.32, 0.12, clamp((alongTube(r) - stops[0]) / (0.09 * k), 0, 1)) * inside;
    }),
  }));
}

/** Buttons down the front; `surface` gives z by trunk station. */
function buttons(mb, form, { from, to, count, surface, weights }) {
  for (let i = 0; i < count; i++) {
    const t = lerp(from, to, (i + 0.35) / count);
    const y = form.y(t);
    const r = 0.0045 * form.k;
    const at = (dx, dy) => [dx * r, y + dy * r, surface(form.t(y + dy * r)) + 0.0012];
    mb.grid([[at(-1, 1), at(1, 1)], [at(-1, -1), at(1, -1)]], { material: MATERIAL.cloth, slot: SLOT.FIXED, weights, shade: [0.86, 0.84, 0.8], ao: 0.9, outside: () => [0, 0, 1] });
  }
}

/** Folded shirt collar round the neck, open in front. */
function collar(mb, form, neck, { slot, shade = 1, open = 0.26, height = 0.032, ease }) {
  const k = form.k;
  const n = 17;
  const weights = (r, c, p) => form.trunkWeights([p[0] * 0.5, Math.min(p[1], form.y(1.05)), p[2]]);
  // More columns near the points of the collar.
  const list = Array.from({ length: n }, (_, i) => {
    const u = lerp(-1, 1, i / (n - 1));
    return Math.PI + u * (0.72 + 0.28 * u * u) * (Math.PI - open);
  });
  const front = (a) => Math.max(0, Math.cos(a)) ** 1.4;
  const at = (a, y, off) => form.trunk(y, a, off);
  const tip = (i) => [1, 0.62, 0.22][Math.min(i, n - 1 - i)] ?? 0;
  // Section of the collar: up the inside, over the fold, down outside, back up underneath to the edge of the shirt.
  const section = list.map((a, i) => {
    const y0 = form.y(neck(a));
    const edge = ease(neck(a), a);
    const top = y0 + height * (1 - 0.35 * front(a)) * k;
    const low = y0 - (0.007 + 0.016 * front(a) + 0.026 * tip(i)) * k;
    const aside = [Math.sin(a) * 0.012 * tip(i) * k, 0, 0];
    return [
      at(a, y0 - 0.006 * k, edge * 0.4),
      at(a, lerp(y0, top, 0.6), 0.0045 * k),
      at(a, top, 0.0065 * k),
      at(a, top + 0.0006, 0.0105 * k),
      at(a, lerp(low, top, 0.45), lerp(edge, 0.0105 * k, 0.45) + 0.0085 * k),
      vadd(at(a, low, edge + 0.0075 * k), aside),
      vadd(at(a, low + 0.001, edge + 0.0035 * k), aside),
      at(a, y0 - 0.004 * k, edge + 0.001 * k),
    ];
  });
  const cap = (points) => {
    const c = [0, 1, 2].map((d) => points.reduce((s, p) => s + p[d], 0) / points.length);
    return points.map((p) => vlerp(c, p, 0.02));
  };
  const columns = [cap(section[0]), ...section, cap(section.at(-1))];
  const rows = columns[0].map((_, r) => columns.map((c) => c[r]));
  mb.grid([...rows, rows[0]], {
    material: MATERIAL.cloth, slot, weights,
    shade: (r) => shade * [0.8, 0.86, 1, 1, 1, 1, 0.94, 0.9, 0.9][r], ao: (r) => [0.45, 0.62, 0.9, 1, 1, 1, 0.82, 0.68, 0.6][r],
    outside: (p, r) => (r <= 1 ? [-p[0], 0.2, form.body.neck[2] - p[2]] : r >= 6 ? [0, -1, 0] : [p[0], 0.5, p[2] - form.body.neck[2]]),
  });
}

/** Ribbed band at a round neck. Its front and back are so close to each other that it has to be kept as it is, see importanceFor(). */
function neckBand(mb, form, neck, { slot, ease, width = 0.014, shade = 0.94, standing = 0, columns = 22, open = 0 }) {
  const list = open > 0 ? Array.from({ length: columns }, (_, i) => lerp(open, TAU - open, i / (columns - 1))) : angles(columns);
  const at = (a, dt, off) => form.trunk(form.y(neck(a)) + dt * form.k, a, ease(neck(a), a) + off);
  const weights = (p) => form.trunkWeights(p);
  if (standing > 0) {
    // Kept near the neck: the trunk widens quickly below it.
    const up = (a, f) => {
      const [x, , z] = form.trunk(form.y(neck(a)) + standing * f * form.k, a, 0.0085 * form.k);
      const [x0, y0, z0] = at(a, -0.003, 0.0022);
      return [lerp(x0, x, f), y0 + standing * f * form.k, lerp(z0, z, f)];
    };
    const outer = [0, 0.5, 1].map((f) => list.map((a) => up(a, f)));
    mb.inRegion(REGION.TRIFLE, () => veil(mb, outer, { slot, weights, shade, thickness: 0.0035, out: (p) => [p[0], 0.1, p[2] - form.body.neck[2]] }));
    return;
  }
  // Well above the cloth: that gets fewer triangles, and would come through a band that lies close.
  const rows = [list.map((a) => at(a, -width - 0.001, 0.0002)), list.map((a) => at(a, -width, 0.0036)), list.map((a) => at(a, 0.001, 0.0036)), list.map((a) => at(a, 0.003, 0.0014)), list.map((a) => at(a, 0.001, -0.005))];
  mb.inRegion(REGION.TRIFLE, () => mb.grid(rows, {
    material: MATERIAL.cloth, slot, closed: open === 0, weights: (r, k, p) => weights(p), shade, ao: (r) => (r >= rows.length - 1 ? 0.6 : 0.95),
    outside: (p, r) => (r >= rows.length - 2 ? [-p[0] * 0.2, 1, form.body.neck[2] - p[2]] : [p[0], 0.4, p[2] - form.body.neck[2]]),
  }));
}

/**
 * Skin of neck and upper chest showing above a neckline.
 * @param {{down?: number, neck?: keyof typeof NECKS}} [o]  neck: of the garment; where that covers the skin it lies deeper, so that
 *   it never comes through
 */
export function addNeck(mb, form, { down = 0.86, neck = 'shirt' } = {}) {
  const columns = 16;
  const ts = [1.27, 1.2, 1.13, 1.07, 1.03, 0.99, 0.95, 0.91, down].filter((t) => t >= down);
  const rows = ts.map((t) => angles(columns).map((a) => {
    const edge = NECKS[neck](a);
    const p = form.trunk(form.y(t), a, -0.0125 * form.k * smoothstep(edge + 0.012, edge - 0.028, t));
    // The two cords of the neck and the hollow between the collar bones.
    const front = Math.exp(-(((Math.abs(wrapAngle(a)) - 0.5) / 0.28) ** 2)) * smoothstep(1.0, 1.06, t) * smoothstep(1.24, 1.12, t);
    const notch = Math.exp(-((wrapAngle(a) / 0.22) ** 2)) * Math.exp(-(((t - 1.0) / 0.035) ** 2));
    return [p[0], p[1], p[2] + (0.0035 * front - 0.006 * notch) * form.k];
  }));
  mb.grid(rows, {
    material: MATERIAL.skin, slot: SLOT.SKIN, closed: true, weights: (r, k, p) => form.trunkWeights(p), shade: SKIN,
    ao: (r, k) => (ts[r] > 1.15 ? 0.5 + 0.25 * (Math.cos((TAU * k) / columns) < 0 ? 1 : 0) : ts[r] > 1.09 ? 0.78 : 1),
  });
}

// --- upper garments -------------------------------------------------------------------------------------------

/**
 * Shirt worn outside the trousers.
 * @param {{sleeves?: 'short' | 'long' | 'rolled', collar?: 'shirt' | 'round' | 'polo', loose?: number, length?: number, rng: import('../shared/rng.js').Rng}} o
 */
export function addShirt(mb, form, { sleeves = 'short', collar: kind = 'shirt', loose = 1, length = -0.14, rng, slot = SLOT.UPPER, trim = null }) {
  const columns = 28;
  const wander = folds(rng, 0.0055 * form.k, [4, 7, 11]);
  const drop = folds(rng, 0.0095 * form.k, [6, 9]);
  const pull = rng.range(0.85, 1.15);
  const fold = (a, y) => {
    // Drag lines from the armpits towards the waist, front and back.
    const t = form.t(y);
    const b = Math.abs(wrapAngle(a));
    const from = Math.min(Math.abs(b - 1.05), Math.abs(b - 2.1));
    const drag = Math.sin((from * 5.2 + (0.78 - t) * 9) * pull) * Math.exp(-(((t - 0.52) / 0.17) ** 2)) * 0.0038 * form.k;
    // Near the hem the folds only stand outwards, so that the cloth clears what is worn underneath.
    const low = smoothstep(form.y(0.45), form.y(-0.1), y);
    return wander(a, y * 2.4) * (1 - low) + drag + (drop(a, y) + 0.0075 * form.k) * low;
  };
  const fall = openCurve([[-0.25, 0.021], [0, 0.017], [0.3, 0.03], [0.5, 0.022], [0.66, 0.0145], [0.85, 0.0105], [1.05, 0.0065]]);
  // Cloth hangs from the chest and shoulder blades instead of following the waist.
  const ease = (t, a) => fall(t) * lerp(0.55, loose, smoothstep(1, 0.5, t)) * form.k * (1 + 0.25 * Math.max(0, -Math.cos(a)) * Math.exp(-(((t - 0.35) / 0.2) ** 2)));
  const neck = kind === 'round' ? NECKS.tee : NECKS.shirt;
  const stations = [...[0.61, 0.52, 0.43, 0.34, 0.25, 0.16, 0.07, -0.02, -0.08].filter((t) => t > length + 0.03), length + 0.012, length];
  const list = angles(columns);
  const raw = bodice(form, columns, { neck, stations, ease, fold, list });
  // Shirt tails: the hem is a little higher at the sides.
  if (kind !== 'round') {
    for (const [i, f] of [[raw.length - 1, 1], [raw.length - 2, 1], [raw.length - 3, 0.5]]) raw[i] = raw[i].map((p, k) => [p[0], p[1] + 0.022 * f * form.k * Math.sin(list[k]) ** 4, p[2]]);
  }
  const { rows, lining } = hem(raw, 0.004, 0.07);
  const ao = bodiceAo(form);
  const weights = (r, k, p) => form.skirtWeights(p);
  mb.grid(rows, { material: MATERIAL.cloth, slot, closed: true, weights, shade: linedShade(lining, (r) => (r === raw.length - 2 ? 0.9 : 1)), ao: linedAo(lining, ao) });
  const off = offTrunk(form, ease, fold);
  if (kind !== 'round') {
    const surface = (t) => form.trunk(form.y(t), 0, off(t, 0))[2];
    buttons(mb, form, { from: 0.9, to: kind === 'polo' ? 0.72 : length + 0.03, count: kind === 'polo' ? 2 : 6, surface, weights });
    collar(mb, form, neck, { slot: trim ?? slot, ease });
  } else neckBand(mb, form, neck, { slot: trim ?? slot, ease });
  const { upperArm, foreArm } = form.body;
  const ends = { short: upperArm * 0.72, long: upperArm + foreArm * 0.985, rolled: upperArm + foreArm * 0.12 };
  const wide = { short: (t) => lerp(0.0125, 0.0175, t), long: (t) => lerp(0.0125, 0.016, t), rolled: (t) => lerp(0.0125, 0.017, t) }[sleeves];
  for (const side of ['l', 'r']) {
    sleeve(mb, form, side, {
      off, end: ends[sleeves], ease: (t) => wide(t) * loose * form.k, slot,
      cuff: sleeves === 'short' ? 0 : sleeves === 'long' ? 0.05 * form.k : 0.045 * form.k,
      gather: sleeves === 'long' ? 0.006 * form.k : -0.004 * form.k,
      fold: folds(rng.fork(`sleeve ${side}`), 0.0032 * form.k, [2, 3, 5]),
    });
  }
  return { sleeveEnd: ends[sleeves] - 0.04, ease: (t, a) => ease(t, a) + 0.006 * form.k };
}

/**
 * Kurta, kameez or frock: an upper garment whose skirt hangs round both legs, with or without side slits.
 * @param {{hem: number, flare?: number, slit?: boolean, sleeves?: number, neck?: 'band' | 'round', fitted?: number, border?: number, rng: any}} o
 *   hem: height of the lower edge above the ground
 */
export function addTunic(mb, form, { hem: hemY, flare = 1, slit = true, sleeves = 0.9, neck: kind = 'band', fitted = 0, border = 0, borderSlot = SLOT.ACCENT, rng, slot = SLOT.UPPER, loose = 1 }) {
  const half = 14;
  const columns = half * 2;
  const wander = folds(rng, 0.004 * form.k, [4, 7, 11]);
  const drop = folds(rng, 0.011 * form.k, [5, 8]);
  const top = form.y(0.12);
  const fold = (a, y) => wander(a, y * 2.4) + drop(a, y * 0.4) * smoothstep(top, hemY, y);
  const fall = openCurve([[-0.25, 0.024], [0, 0.02], [0.3, 0.034 - 0.022 * fitted], [0.5, 0.025 - 0.012 * fitted], [0.66, 0.0155], [0.85, 0.0105], [1.05, 0.0065]]);
  const ease = (t) => fall(t) * form.k * lerp(1, loose, smoothstep(1, 0.6, t));
  const neck = NECKS[kind];
  const stations = [0.6, 0.5, 0.4, 0.31, 0.22, 0.12];
  const upper = bodice(form, columns, { neck, stations, ease, fold });
  const hip = upper.at(-1);
  // Below the hip the skirt widens evenly down to the hem.
  const rowsBelow = [];
  const levels = [];
  const y0 = form.y(0.12);
  for (const f of [0.14, 0.3, 0.46, 0.62, 0.78, 0.9]) levels.push(lerp(y0, hemY, f));
  if (border > 0) levels.push(hemY + border, hemY + border);
  levels.push(hemY);
  for (const y of levels) {
    rowsBelow.push(angles(columns).map((a) => {
      const body = form.trunk(Math.max(y, form.y(-0.06)), a, ease(0) + 0.004 * form.k);
      const grow = 1 + 0.17 * flare * ((y0 - y) / (y0 - form.body.knee));
      const f = fold(a, y);
      return [body[0] * grow + Math.sin(a) * f, y, body[2] * (grow + 0.04) + Math.cos(a) * f];
    }));
  }
  const weights = (r, k, p) => form.skirtWeights(p);
  const ao = bodiceAo(form);
  const slotOf = (offset) => (r) => (border > 0 && r + offset >= upper.length + levels.length - 1 && r + offset < upper.length + levels.length ? borderSlot : slot);
  if (!slit) {
    mb.grid([...upper, ...rowsBelow], { material: MATERIAL.cloth, slot: slotOf(0), closed: true, weights, ao });
  } else {
    const normals = tubeNormals([...upper, ...rowsBelow]);
    mb.grid(upper, { material: MATERIAL.cloth, slot, closed: true, weights, ao, normal: (r, c) => normals[r][c] });
    // Front and back panel, each a little wider than half, overlapping at the slits; double so that both faces show.
    for (const front of [true, false]) {
      const quarter = half / 2;
      const span = Array.from({ length: half + 1 }, (_, i) => (((front ? -quarter : quarter) + i) % columns + columns) % columns);
      const panel = [hip, ...rowsBelow].map((row, r) => span.map((c, i) => {
        const p = row[c];
        const edge = i === 0 || i === half ? 1 : 0;
        const open = edge * smoothstep(0, 3, r) * 0.012 * form.k;
        return [p[0] * (1 - open * 0.4), p[1], p[2] + (front ? 1 : -1) * open];
      }));
      veil(mb, panel, {
        slot: slotOf(upper.length - 1), weights: (p) => form.skirtWeights(p), end: false,
        normals: panel.map((_, r) => span.map((c) => normals[upper.length - 1 + r][c])),
        out: (p) => [p[0] * 0.4, 0, p[2]],
      });
    }
  }
  if (kind === 'band') {
    neckBand(mb, form, neck, { slot, ease, standing: 0.024, open: 0.16, columns: 21 });
    const off = offTrunk(form, ease, fold);
    buttons(mb, form, { from: 0.93, to: 0.54, count: 4, surface: (t) => form.trunk(form.y(t), 0, off(t, 0))[2], weights });
  } else neckBand(mb, form, neck, { slot: border > 0 ? borderSlot : slot, ease, width: 0.012, columns });
  const { upperArm, foreArm } = form.body;
  const end = sleeves <= 1 ? (upperArm + foreArm) * sleeves : sleeves;
  for (const side of ['l', 'r']) {
    sleeve(mb, form, side, { off: offTrunk(form, ease, fold), end, ease: (t) => lerp(0.0125, 0.0175 - 0.004 * fitted, t) * form.k * loose, slot, border: border * 0.6, fold: folds(rng.fork(`sleeve ${side}`), 0.003 * form.k, [2, 3, 5]) });
  }
  return { sleeveEnd: end - 0.04, ease: (t) => ease(t) + 0.004 * form.k };
}

/** Short fitted blouse worn under a sari, with the skin of the waist below it. */
export function addBlouse(mb, form, { sleeve: length = 0.6, rng, slot = SLOT.UPPER }) {
  const columns = 26;
  const ease = (t, a) => {
    // Pressed down a little where the end of the sari lies over it.
    const d = wrapAngle(a);
    const under = smoothstep(-2.2, -1.9, d) * smoothstep(1.1, 0.9, d) * smoothstep(0.9, 0.82, t);
    return (lerp(0.0055, 0.0075, smoothstep(0.9, 0.6, t)) - 0.005 * under) * form.k;
  };
  const neck = NECKS.blouse;
  const fold = folds(rng, 0.0014, [6, 9]);
  const raw = bodice(form, columns, { neck, stations: [0.62, 0.55, 0.49, 0.44], ease, fold, sink: [0.005] }); // its border is narrow
  const { rows, lining } = hem(raw, 0.003, 0.03);
  mb.grid(rows, { material: MATERIAL.cloth, slot, closed: true, weights: (r, k, p) => form.trunkWeights(p), shade: linedShade(lining, 1), ao: linedAo(lining, bodiceAo(form)) });
  neckBand(mb, form, neck, { slot: SLOT.ACCENT, ease, width: 0.008, columns });
  const waist = [0.5, 0.45, 0.41, 0.37, 0.32, 0.27];
  mb.grid(waist.map((t) => angles(20).map((a) => form.trunk(form.y(t), a, 0))), { material: MATERIAL.skin, slot: SLOT.SKIN, closed: true, weights: (r, k, p) => form.trunkWeights(p), shade: SKIN, ao: (r) => [0.4, 0.6, 0.85, 0.9, 0.8, 0.6][r] });
  const end = form.body.upperArm * length;
  for (const side of ['l', 'r']) sleeve(mb, form, side, { off: offTrunk(form, ease, fold), end, ease: (t) => lerp(0.007, 0.0065, t) * form.k, slot, border: 0.018 * form.k });
  return { sleeveEnd: end - 0.035 };
}

// --- round both legs ------------------------------------------------------------------------------------------

/**
 * Cloth wrapped round the hips and falling round both legs: sari, lungi, plain skirt.
 * @param {object} o
 * @param {number} o.hem        height of the lower edge
 * @param {number} [o.waist]    trunk station of the upper edge
 * @param {number} [o.width]    half breadth at the hem relative to the hips
 * @param {number} [o.pleats]   number of pleats in front
 * @param {number} [o.pleatWidth] half width of the pleated part at the hem, metres
 * @param {number} [o.shift]    where the pleats are, metres to the left
 * @param {number} [o.border]   width of the coloured band along the lower edge
 * @param {number} [o.overlap]  > 0: the free edge of a wrapped cloth lies this many metres from the middle
 */
export function addWrap(mb, form, { hem: hemY, waist = 0.31, width = 1.06, depth = 1.12, pleats = 0, pleatWidth = 0.075, shift = 0, border = 0, line = 0, overlap = 0, rng, slot = SLOT.LOWER, roll = 0 }) {
  const k = form.k;
  const drop = folds(rng, 0.014 * k, [3, 5, 8]);
  // Nobody winds it so that the hem is level: higher in front, where the feet show, and a little uneven all round.
  const uneven = folds(rng, 0.009 * k, [2, 3, 7]);
  const lift = (a) => 0.009 * k * (1 + Math.cos(a)) + uneven(a, 0);
  // Columns: evenly round, plus the pleats' own in front.
  const list = [];
  const pleated = [];
  const reach = 0.95;
  if (pleats > 0) {
    const n = pleats * 3;
    for (let i = 0; i <= n; i++) {
      list.push(lerp(-reach, reach, i / n) * 0.42);
      pleated.push(i);
    }
    const rest = 20;
    for (let i = 1; i < rest; i++) {
      list.push(0.42 * reach + ((TAU - 0.84 * reach) * i) / rest);
      pleated.push(-1);
    }
  } else {
    for (const a of angles(30)) {
      list.push(a);
      pleated.push(-1);
    }
  }
  const yTop = form.y(waist);
  const yHip = form.y(-0.03);
  const levels = [yTop, form.y(waist - 0.05), ...[0.66, 0.4, 0.18].map((f) => lerp(yHip, form.y(waist), f)), yHip];
  // The lining begins at a row of the outside, otherwise it comes through where the cloth is bent.
  const turn = 0.06;
  const under = [0.1, 0.22, 0.36, 0.52, 0.68, 0.84].map((f) => lerp(yHip, hemY, f)).filter((y) => y > hemY + border + line + 0.015);
  if (border === 0) under[under.length - 1] = hemY + turn;
  levels.push(...under);
  const bands = new Set();
  if (line > 0) {
    levels.push(hemY + border + line * 2, hemY + border + line * 2);
    bands.add(levels.length - 1);
    levels.push(hemY + border + line, hemY + border + line);
  }
  if (border > 0) {
    levels.push(hemY + border, hemY + border);
    bands.add(levels.length - 1);
  }
  levels.push(hemY);
  if (border > 0) bands.add(levels.length - 1);
  const hipW = form.curves.w(-0.05) + 0.016 * k;
  const hipD = (form.curves.f(-0.05) + form.curves.b(-0.05)) / 2 + 0.014 * k;
  const raw = levels.map((y, r) =>
    list.map((a, c) => {
      const f = clamp((yHip - y) / (yHip - hemY), 0, 1);
      const onBody = form.trunk(Math.max(y, yHip), a, lerp(0.006, 0.017, smoothstep(yTop, yHip, y)) * k);
      // Hanging part: from the hips to the ring at the hem.
      const waistline = 1 - 0.085 * Math.sin(Math.PI * Math.min(1, f * 1.1));
      const w = hipW * lerp(1, width, f * f) * waistline;
      const d = hipD * lerp(1, depth, f * f) * waistline;
      const n = 2 / lerp(2.25, 2.5, f);
      const s = Math.sin(a);
      const o = Math.cos(a);
      const hang = [w * Math.sign(s) * Math.abs(s) ** n, y, -0.006 * k + d * Math.sign(o) * Math.abs(o) ** n];
      let p = vlerp(onBody, hang, smoothstep(0, 0.22, f));
      p[1] = y;
      const out = vnorm([s / w, 0, o / d]);
      const flow = drop(a, y * 0.6) * smoothstep(yHip + 0.05, hemY, y);
      p = vmad(p, out, flow * (pleated[c] >= 0 ? 0.3 : 1));
      if (pleated[c] >= 0) {
        // Knife pleats: out, across, back in; closed at the waist, opening downwards.
        const open = smoothstep(form.y(waist * 0.8), hemY, y);
        const step = pleated[c] % 3;
        const edge = pleated[c] === 0 || pleated[c] === pleats * 3;
        const x = lerp(-1, 1, pleated[c] / (pleats * 3)) * lerp(0.03 * k, pleatWidth, open) + shift * smoothstep(yTop, hemY, y);
        const height = edge ? 0 : [0.002, 0.021, 0.015][step] * lerp(0.35, 1.2, open) * k;
        const lean = step === 2 ? 0.002 * open : 0;
        p = [x + lean, y, p[2] + height + 0.003 * k];
      }
      if (overlap > 0) {
        // Free edge of the outer layer: a step in the surface that runs down from the waist.
        const at = wrapAngle(a - overlap / hipW);
        p = vmad(p, out, 0.007 * k * smoothstep(-0.09, 0.02, at) * smoothstep(1.6, 0.3, at));
      }
      p[1] = y + lift(a) * smoothstep(yHip, hemY, y);
      return p;
    }),
  );
  // The cloth is stretched over the hips: no corner where it leaves them.
  for (let pass = 0; pass < 14; pass++) {
    const before = raw.map((row) => row.map((p) => p.slice()));
    for (let r = 1; r < 9 && r + 1 < raw.length; r++) {
      if (levels[r + 1] === levels[r] || levels[r] === levels[r - 1]) continue;
      const t = (levels[r - 1] - levels[r]) / (levels[r - 1] - levels[r + 1]);
      raw[r].forEach((p, c) => {
        for (const d of [0, 2]) p[d] = lerp(p[d], lerp(before[r - 1][c][d], before[r + 1][c][d], t), 0.5);
      });
    }
  }
  const { rows, lining } = hem(raw, 0.007, turn);
  mb.grid(rows, {
    material: MATERIAL.cloth,
    slot: (r) => (bands.has(r) ? SLOT.ACCENT : slot),
    closed: true, crosswise: true, // the length of the cloth goes round the body
    weights: (r, c, p) => form.skirtWeights(p, list[c]),
    shade: linedShade(lining, (r, c) => (pleated[c] >= 0 && pleated[c] % 3 === 0 ? 0.9 : 1)),
    ao: linedAo(lining, (r, c) => {
      const y = levels[Math.min(r, levels.length - 1)];
      const deep = pleated[c] >= 0 && pleated[c] % 3 === 0 ? lerp(0.95, 0.6, smoothstep(yHip, hemY, y)) : 1;
      return deep;
    }),
  });
  if (roll > 0) {
    // Rolled or knotted edge at the waist.
    const n = 20;
    const ring = (dy, off) => angles(n).map((a) => form.trunk(yTop + dy * k, a, (0.006 + off) * k));
    mb.grid([ring(-0.012, 0.002), ring(-0.006, roll), ring(0.008, roll), ring(0.013, 0.001)], { material: MATERIAL.cloth, slot, closed: true, crosswise: true, weights: (r, c, p) => form.trunkWeights(p), ao: (r) => [0.6, 1, 1, 0.7][r] });
  }
}

/** Point on the front or back of the trunk at a sideways distance x. */
export function onTrunk(form, x, t, off, behind = false) {
  const half = form.curves.w(t) + off;
  const a = Math.asin(clamp(Math.abs(x) / half, 0, 0.985) ** (form.curves.n(t) / 2));
  const p = form.trunk(form.y(t), behind ? Math.PI - a : a, off);
  return [x, p[1], p[2]];
}

/** Point on top of the shoulder at a sideways distance x; `forward` along z. */
const shoulderLine = openCurve([[0.05, 1.045], [0.064, 1.035], [0.1, 0.985], [0.137, 0.93]]);
function onShoulder(form, x, lift, forward) {
  const t = shoulderLine(Math.abs(x) / form.k);
  return [x, form.y(t) + lift, form.curves.z(t) + forward];
}

/**
 * Lays cloth over trunk and shoulders. Every point of the grid goes from its place in `base` along its direction until it rests
 * on the body, and then as far out as the taut cloth between its neighbours asks for.
 * @param {number[][][]} base
 * @param {number[][][]} dirs
 * @param {{ease: (p: number[], r: number) => number, arm?: (p: number[]) => number | null, along?: number, free?: boolean, pinned?: (r: number) => boolean}} o
 *   along: how much more the cloth is stretched along the rows' sequence than across it; free: the last row hangs;
 *   pinned: rows that stay at their place in `base`
 */
export function lay(form, base, dirs, { ease, arm = ease, along = 0.8, free = false, pinned = () => false }) {
  const contact = base.map((row, r) => row.map((p, c) => (pinned(r) ? 0 : form.rest(p, dirs[r][c], ease(p, r), arm(p, r)))));
  const out = contact.map((row) => row.slice());
  const at = (r, c) => vmad(base[r][c], dirs[r][c], out[r][c]);
  const [n, m] = [base.length, base[0].length];
  const length = (r, c) => vlen(vsub(base[r + 1][c], base[r][c])) + 1e-6;
  for (let pass = 0; pass < 60; pass++) {
    for (let r = 0; r < n; r++) {
      if (pinned(r)) continue;
      for (let c = 0; c < m; c++) {
        const before = r > 0 ? at(r - 1, c) : null;
        const after = r + 1 < n ? at(r + 1, c) : free ? before : null;
        const wide = c > 0 && c + 1 < m ? vlerp(at(r, c - 1), at(r, c + 1), 0.5) : null;
        const long = before && after ? vlerp(before, after, r + 1 < n ? length(r - 1, c) / (length(r - 1, c) + length(r, c)) : 0) : null;
        if (!long && !wide) continue;
        const goal = long && wide ? vlerp(wide, long, along) : long ?? wide;
        const d = dirs[r][c];
        const s = (goal[0] - base[r][c][0]) * d[0] + (goal[1] - base[r][c][1]) * d[1] + (goal[2] - base[r][c][2]) * d[2];
        out[r][c] = Math.max(contact[r][c], lerp(out[r][c], s, 0.7));
      }
    }
  }
  return base.map((row, r) => row.map((p, c) => at(r, c)));
}

/** Weights of cloth on top of a shoulder: towards the arm it moves with the sleeve under it. */
function shoulderWeights(form, p) {
  const side = p[0] >= 0 ? 'l' : 'r';
  const { k, body } = form;
  const x = Math.abs(p[0]);
  const out = smoothstep(0.05 * k, 0.12 * k, x);
  const onArm = smoothstep(0.098 * k, 0.138 * k, x);
  return [[JOINT.chest, (1 - 0.75 * out) * (1 - onArm)], [JOINT[`clavicle_${side}`], 0.75 * out * (1 - onArm)], ...form.armWeights(side, x - body.shoulder[0]).map(([j, w]) => [j, w * onArm])];
}

/** Cloth hanging down the back: follows the back, not the shoulder blade, and low down the seat. */
function tailWeights(form, p) {
  const { body, k } = form;
  const chest = smoothstep(body.chest[1] - 0.1 * k, body.chest[1] + 0.08 * k, p[1]);
  const spine = smoothstep(body.spine[1] - 0.12 * k, body.spine[1] + 0.04 * k, p[1]) * (1 - chest);
  const low = smoothstep(body.hip + 0.02 * k, body.hip - 0.3 * k, p[1]) * 0.75;
  const rest = 1 - chest - spine;
  return [[JOINT.chest, chest], [JOINT.spine, spine], [JOINT.pelvis, rest * (1 - low)], ...form.skirtWeights([p[0], Math.min(p[1], form.drape[0]), p[2]], Math.atan2(p[0], p[2])).map(([j, w]) => [j, w * rest * low])];
}

/**
 * The free end of a sari: from the right hip across the front, over the left shoulder and down the back.
 * @param {{end?: number, spread?: number, border?: number, panel?: number, cover?: boolean}} o
 *   end: height above the ground where it ends behind; panel: length of the contrasting end piece
 */
export function addPallu(mb, form, { end = null, spread = 1, border = 0.035, rng, panel = 0.16, tail = true }) {
  const k = form.k;
  const y = (t) => form.y(t);
  const last = end ?? form.body.knee + 0.12 * k;
  // Two edges, each [direction, height]; the lower edge comes first. It begins as the wrap round the right hip and rises slantwise
  // over the belly to the left side of the waist: a level edge would look like a belt.
  const lower = [[-160, 0.1], [-126, 0.06], [-94, 0.05], [-62, 0.08], [-30, 0.145], [2, 0.225], [32, 0.32], [55, 0.45], [64, 0.62], [60, 0.76], [54, 0.87]];
  const upper = [[-156, 0.33], [-128, 0.385], [-102, 0.5], [-80, 0.61], [-60, 0.7], [-42, 0.775], [-24, 0.845], [-6, 0.9], [9, 0.94], [22, 0.972], [31, 0.995]];
  const gather = [0, 0.09, 0.2, 0.33, 0.46, 0.59, 0.72, 0.86, 1];
  const columns = gather.length;
  const wave = folds(rng, 0.004 * k, [3, 7]);
  const base = [];
  const dirs = [];
  const info = [];
  /** Height of the folds. */
  const depth = [];
  lower.forEach(([a0, t0], r) => {
    const [a1, t1] = upper[r];
    const points = gather.map((g) => {
      const a = lerp(a0, a1, g) * DEG;
      const yy = lerp(y(t0), y(t1), g);
      // In front it is laid on from the front, so that it goes over the shoulder's sleeve instead of round it.
      const from = Math.min(a, 0);
      return { p: form.trunk(yy, a, 0), d: [Math.sin(from), 0, Math.cos(from)], w: 0.6 * wave(a, yy) };
    });
    base.push(points.map((q) => q.p));
    // Towards the shoulder the directions turn upwards.
    const up = smoothstep(0.7, 1, r / (lower.length - 1)) * 0.75;
    dirs.push(points.map((q) => vnorm([q.d[0], up, q.d[2]])));
    info.push('front');
    depth.push(gather.map((g, c) => (c % 2 ? lerp(0.002, 0.006, r / (lower.length - 1)) * k : 0) + points[c].w));
  });
  // Over the shoulder: a gathered band between neck and sleeve.
  for (const forward of [0.046, 0.008, -0.036]) {
    base.push(gather.map((g) => [lerp(0.124, 0.068, g) * k, y(0.93), form.curves.z(0.98) + forward * k]));
    dirs.push(gather.map(() => vnorm([0.12, 1, forward * 6])));
    info.push('top');
    depth.push(gather.map((g, c) => (c % 2 ? 0.006 * k : 0)));
  }
  // Down the back it opens out a little.
  const backTop = y(0.88);
  const levels = [0, 0.14, 0.3, 0.46, 0.62, 0.78, 0.9].map((f) => lerp(backTop, last, f));
  const panelTop = last + panel * k;
  levels.push(panelTop, panelTop, last + 0.012 * k, last);
  levels.sort((p, q) => q - p);
  for (const yy of tail ? levels : []) {
    const f = clamp((backTop - yy) / (backTop - last), 0, 1);
    const w0 = lerp(0.121, 0.15 * spread, f) * k;
    const w1 = lerp(0.05, -0.055 * spread, smoothstep(0, 0.8, f)) * k;
    base.push(gather.map((g) => [lerp(w0, w1, g), yy, -0.03 * k]));
    dirs.push(gather.map(() => [0, 0, -1]));
    info.push('back');
    depth.push(gather.map((g, c) => (c % 2 ? lerp(0.008, 0.014, f) * k : 0)));
  }
  // It comes out of the wrap round the hips; behind, over the seat, there is more cloth underneath than over the blouse.
  const ease = (p, r) => (r === 0 ? 0.009 : info[r] === 'back' ? lerp(0.0145, 0.03, smoothstep(y(0.42), y(0.2), p[1])) : lerp(0.0148, 0.0205, smoothstep(y(0.23), y(0.06), p[1]))) * k;
  const rows = lay(form, base, dirs, { ease, arm: (p) => (p[0] > 0 ? 0.005 * k : null), free: tail }).map((row, r) => row.map((p, c) => vmad(p, dirs[r][c], depth[r][c])));
  const count = rows.length;
  const weights = (p, r) => {
    const kind = info[r];
    if (kind === 'top') return shoulderWeights(form, p);
    if (kind === 'front') return form.skirtWeights(p);
    return tailWeights(form, p);
  };
  const outwards = (p, r) => (info[r] === 'front' ? [p[0] * 0.5, dirs[r][0][1] * 0.1, p[2]] : dirs[r][0]);
  // Edge columns doubled so that the border has a hard edge.
  const edgeAt = border / 0.45;
  const wide = (row) => [row[0], vlerp(row[0], row[1], 0.62), vlerp(row[0], row[1], 0.62), ...row.slice(1, -1), vlerp(row.at(-1), row.at(-2), 0.62), vlerp(row.at(-1), row.at(-2), 0.62), row.at(-1)];
  const outer = rows.map(wide);
  const columnsWide = outer[0].length;
  const panelRow = tail ? lower.length + 3 + levels.indexOf(panelTop) + 1 : Infinity;
  const isBorder = (c) => edgeAt > 0 && (c <= 1 || c >= columnsWide - 2);
  const slotAt = (r, c) => (isBorder(c) ? SLOT.ACCENT : r >= panelRow ? (r >= count - 1 ? SLOT.ACCENT : SLOT.DRAPE) : SLOT.LOWER);
  veil(mb, outer, {
    slot: slotAt, weights, out: outwards,
    shade: (r, c) => (isBorder(c) ? 1 : c % 2 ? 1 : 0.94),
    ao: (r, c) => (isBorder(c) ? 0.95 : c % 2 ? 1 : 0.86),
  });
}

/**
 * End of a sari drawn over the head, as many women wear it: over the crown, onto the shoulders and down the back.
 * The cloth is laid over head and shoulders like a net: it touches them where they stand out and spans the hollow of the
 * neck in between.
 * @param {{end?: number, slot?: number, border?: boolean, knot?: boolean, rng: any}} o  end: height above the ground;
 *   knot: there is a bun underneath
 */
export function addHeadCover(mb, form, head, { slot = SLOT.LOWER, border = true, end = null, knot = false, rng }) {
  const { k, body } = form;
  const s = head.shape.scale;
  const columns = 19;
  const last = end ?? body.hip + 0.05 * k;
  const centre = [0, body.neck[1] + 0.03 * k, body.neck[2] + 0.012 * k];
  const solids = [
    { c: head.out([0, 0.05, -0.012]), r: [0.0865 * s, 0.112 * s, 0.11 * s] },
    { c: [0, form.y(0.86), form.curves.z(0.9)], r: [0.172 * k, 0.074 * k, 0.108 * k] },
  ];
  if (knot) solids.push({ c: head.out([0, 0.012, -0.112]), r: [0.036 * s, 0.036 * s, 0.032 * s] });
  /** Distance to the surface of head or shoulders in a direction. */
  const distanceTo = (d) => {
    let far = 0;
    for (const { c, r } of solids) {
      const o = [0, 1, 2].map((e) => (centre[e] - c[e]) / r[e]);
      const v = [0, 1, 2].map((e) => d[e] / r[e]);
      const a = v[0] ** 2 + v[1] ** 2 + v[2] ** 2;
      const b = o[0] * v[0] + o[1] * v[1] + o[2] * v[2];
      const q = b * b - a * (o[0] ** 2 + o[1] ** 2 + o[2] ** 2 - 1);
      if (q > 0) far = Math.max(far, (-b + Math.sqrt(q)) / a);
    }
    return far;
  };
  const tilts = [-13, -9, 3, 17, 31, 45, 58, 70, 82, 93];
  const count = tilts.length;
  const across = Array.from({ length: columns }, (_, c) => lerp(1, -1, c / (columns - 1)));
  // Every row runs from the top of one shoulder over the head to the other; the first is the front edge, the last lies on the back.
  const directions = tilts.map((tilt, r) => {
    const f = r / (count - 1);
    const middle = [0, Math.cos(tilt * DEG), -Math.sin(tilt * DEG)];
    const shoulder = onShoulder(form, lerp(0.128, 0.137, f) * k, 0.02 * k, lerp(0.052, -0.06, f) * k);
    const end1 = vsub(shoulder, centre);
    const reach = Math.hypot(...end1);
    const e = vscale(end1, 1 / reach);
    const angle = Math.acos(clamp(middle[1] * e[1] + middle[2] * e[2], -1, 1));
    return across.map((u) => {
      const w = Math.abs(u) * angle;
      const d = vnorm(vadd(vscale(middle, Math.sin(angle - w)), vscale([Math.sign(u) * e[0], e[1], e[2]], Math.sin(w))));
      return { d, end: Math.abs(u) > 0.999 ? reach : 0 };
    });
  });
  const least = directions.map((row) => row.map(({ d, end: fixed }) => fixed || distanceTo(d) + 0.006 * k));
  const net = least.map((row) => row.map((v) => Math.max(v, 0.1 * k)));
  const place = (r, c) => vmad(centre, directions[r][c].d, net[r][c]);
  for (let pass = 0; pass < 140; pass++) {
    for (let r = 0; r < count; r++) {
      for (let c = 1; c + 1 < columns; c++) {
        // Hanging cloth is pulled along its rows more than across them.
        const near = [place(r, c - 1), place(r, c + 1), place(r, c - 1), place(r, c + 1)];
        if (r > 0 && r + 1 < count) near.push(place(r - 1, c), place(r + 1, c));
        const mean = [0, 1, 2].map((e) => near.reduce((t, p) => t + p[e], 0) / near.length - centre[e]);
        const { d } = directions[r][c];
        net[r][c] = Math.max(least[r][c], lerp(net[r][c], mean[0] * d[0] + mean[1] * d[1] + mean[2] * d[2], 0.7));
      }
    }
  }
  // Folds fall from the crown past the temples and down the back: no two of them equally deep.
  const phase = rng.range(0, TAU);
  const deep = across.map(() => rng.range(0.35, 1.5));
  const fold = (c, amount) => Math.sin(c * 2.15 + phase) * deep[c] * amount * k;
  const over = tilts.map((tilt, r) => across.map((u, c) => vadd(place(r, c), vscale(directions[r][c].d, 0.004 * k + fold(c, 0.007) * smoothstep(0.3, 0.85, Math.abs(u) + tilt / 160)))));
  const levels = [0.8, 0.66, 0.52, 0.38, 0.24, 0.1].map((t) => form.y(t)).filter((y) => y > last + 0.05);
  levels.push(last + 0.03 * k, last + 0.03 * k, last);
  // It falls straight from the shoulder blades and does not follow the hollow of the back.
  const blades = onTrunk(form, 0, 0.72, 0.022 * k, true)[2];
  const back = levels.map((y) => {
    const f = (form.y(0.8) - y) / (form.y(0.8) - last);
    const t = Math.max(form.t(y), -0.08);
    return across.map((u, c) => {
      const p = onTrunk(form, u * lerp(0.152, 0.13, f) * k, t, 0.022 * k, true);
      return [p[0], y + (y < last + 0.05 * k ? 0.006 * k * Math.sin(c * 0.7 + phase) : 0), Math.min(p[2], blades) - fold(c, lerp(0.007, 0.012, f)) - 0.006 * k];
    });
  });
  const outer = [...over, ...back];
  const n = outer.length;
  const weights = (p, r) => {
    if (r >= over.length) return tailWeights(form, p);
    const h = smoothstep(body.neck[1] + 0.045 * k, body.head[1] + 0.03 * k, p[1]);
    const low = smoothstep(body.neck[1] + 0.045 * k, body.neck[1] - 0.02 * k, p[1]);
    return [[JOINT.head, h], [JOINT.neck, (1 - h) * (1 - low)], [JOINT.chest, (1 - h) * low]];
  };
  mb.inRegion(REGION.COVER, () => veil(mb, outer, {
    // The border runs round the whole cloth: over the forehead, along the shoulders, down the back and across.
    slot: (r, c) => (border && (r <= 1 || r >= n - 2 || (r > over.length && (c <= 1 || c >= columns - 1))) ? SLOT.ACCENT : slot), weights, thickness: 0.004, start: true,
    shade: (r, c) => 1 - 0.22 * clamp(-fold(c, 1) / k, 0, 1) * (r >= over.length ? 1 : smoothstep(0.3, 0.85, Math.abs(across[c]) + tilts[r] / 160)),
    out: (p, r) => (r >= over.length ? [p[0] * 0.3, 0, -1] : vsub(p, centre)),
  }));
}

// --- one tube per leg -----------------------------------------------------------------------------------------

/**
 * Trousers, pyjama, salwar, leggings, shorts: each half runs from the waist to its hem without a seam at the thigh.
 * @param {object} o
 * @param {number} o.hem     height of the lower edge
 * @param {(f: number) => number} o.ease metres off the leg, f = 0 at the crotch, 1 at the hem
 * @param {number} [o.break] folds above the foot, metres
 * @param {boolean} [o.wound] not sewn but wound: the length of the cloth goes round the leg
 * @param {number} [o.flat]  share by which it lies closer in front, on the inner side, where something else hangs over it
 */
export function addTrousers(mb, form, { hem: hemY, waist = 0.2, ease, rng, slot = SLOT.LOWER, break: crease = 0, cuff = 0, stripe = 0, seat = 0.013, fold = 0.0035, wound = false, flat = 0 }) {
  const { body } = form;
  const k = form.k;
  const outer = 11;
  const inner = 7;
  const columns = outer + inner;
  const crotch = body.hip - 0.1 * k;
  const levels = [form.y(waist), form.y(0.1), body.hip, body.hip - 0.05 * k, crotch, crotch - 0.028 * k, crotch - 0.065 * k, crotch - 0.115 * k];
  const knee = body.knee;
  for (const d of [0.13, 0.075, 0.035, 0, -0.035, -0.075]) if (knee + d * k < levels.at(-1) - 0.02 && knee + d * k > hemY + 0.03) levels.push(knee + d * k);
  for (const f of [0.45, 0.62, 0.76]) {
    const y = lerp(knee, body.ankle, f);
    if (y < levels.at(-1) - 0.02 && y > hemY + 0.045) levels.push(y);
  }
  if (crease > 0) levels.push(hemY + 0.085 * k, hemY + 0.055 * k, hemY + 0.028 * k);
  if (cuff > 0) levels.push(hemY + cuff, hemY + cuff);
  levels.push(hemY);
  for (const side of ['l', 'r']) {
    const s = signOf(side);
    const wander = folds(rng.fork(side), fold * k, [2, 3, 5]);
    const raw = levels.map((y) => {
      const f = clamp((crotch - y) / (crotch - hemY), 0, 1);
      const leg = smoothstep(crotch + 0.02 * k, crotch - 0.085 * k, y);
      const off = ease(f);
      const thigh = y >= knee;
      const [w, d, z] = form.limb(thigh ? 'thigh' : 'shin', clamp(thigh ? (body.hip - y) / form.rig.thigh : (knee - y) / form.rig.shank, 0, 1), 0);
      const kneeFold = Math.exp(-(((y - knee) / (0.05 * k)) ** 2)) * Math.cos((y - knee) * 88) * 0.0045 * k;
      const ankleFold = crease * smoothstep(hemY + 0.12 * k, hemY + 0.02 * k, y) * Math.sin((y - hemY) * 110 / k);
      return Array.from({ length: columns }, (_, c) => {
        const isInner = c >= outer;
        const u = isInner ? (c - outer + 1) / (inner + 1) : c / (outer - 1);
        // Direction round the trunk (outer half only) and round the leg.
        const a = u * Math.PI;
        const angle = isInner ? lerp(235, 305, u) * DEG : lerp(-55, 235, u) * DEG;
        let trunk;
        if (!isInner) trunk = form.trunk(Math.max(y, crotch - 0.03 * k), a, seat * k);
        else {
          const rear = form.trunk(Math.max(y, crotch - 0.03 * k), Math.PI, seat * k);
          const front = form.trunk(Math.max(y, crotch - 0.03 * k), 0, seat * k);
          trunk = vlerp(rear, front, u);
        }
        const behind = Math.max(0, -Math.cos(angle));
        const ahead = Math.max(0, Math.cos(angle));
        const covered = flat > 0 ? flat * Math.exp(-(((wrapAngle(angle) + 0.6) / 0.95) ** 2)) : 0;
        const extra = off * (1 - covered) + wander(angle, y * 1.7) * (1 - covered) * smoothstep(0, 0.2, f) + kneeFold * (behind + 0.35 * ahead) * smoothstep(0.004, 0.012, off) + ankleFold * (0.4 + ahead);
        const p = [body.hipHalf + (w + extra) * Math.sin(angle), y, z + (d + extra) * Math.cos(angle)];
        const q = vlerp([trunk[0], y, trunk[2]], p, leg);
        // Gusset: the inside hangs a little lower than the outside at the crotch.
        const low = isInner ? 0.012 * k * Math.sin(u * Math.PI) * Math.exp(-(((y - crotch) / (0.03 * k)) ** 2)) : 0;
        return [s * Math.max(isInner ? -0.004 * leg : 0, q[0]), y - low, q[2]];
      });
    });
    const { rows, lining } = hem(raw, 0.004, 0.06);
    const crotchRow = levels.indexOf(crotch);
    mb.inRegion(side === 'l' ? REGION.LEG_L : REGION.LEG_R, () => mb.grid(rows, {
      material: MATERIAL.cloth,
      slot: (r, c) => (stripe > 0 && r < lining && c >= 4 && c <= 5 ? SLOT.ACCENT : cuff > 0 && r === levels.length - 1 ? SLOT.ACCENT : slot),
      closed: true, crosswise: wound,
      weights: (r, c, p) => form.legWeights(side, p),
      // Above the crotch both legs are one surface, that of the trunk.
      normal: (r, c, n) => {
        const y = levels[r];
        const share = c < outer && y >= crotch - 0.03 * k ? smoothstep(crotch - 0.03 * k, crotch + 0.01 * k, y) : 0;
        return share > 0 ? vnorm(vlerp(n, form.normal(rows[r][c], () => seat * k), share)) : null;
      },
      shade: linedShade(lining, 1),
      // Dark between the thighs. By place, not by column: fewer triangles mix the columns.
      ao: linedAo(lining, (r, c, [x, y]) => 1 - 0.5 * smoothstep(0.062 * k, 0.012 * k, Math.abs(x)) * smoothstep(crotch + 0.005 * k, crotch - 0.035 * k, y) * smoothstep(knee - 0.05 * k, crotch - 0.03 * k, y)),
      outside: (p, r) => {
        const y = levels[Math.min(r, levels.length - 1)];
        const centre = [s * lerp(0.05 * k, body.hipHalf, smoothstep(crotch + 0.02, crotch - 0.08, y)), p[1], 0];
        return vscale(vsub(p, centre), r > lining ? -1 : 1);
      },
      skip: (r, c) => r < crotchRow && c >= outer - 1 && c < columns,
    }));
  }
}

/**
 * Dhoti: wide legs of thin cloth ending below the knee, the pleated end hanging in front and the other tucked in behind.
 * @param {{hem: number, border?: number, from?: number, rng: any}} o  from: height at which the pleats come out from under a kurta
 */
export function addDhoti(mb, form, { hem: hemY, border = 0.02, rng, from = null }) {
  const k = form.k;
  // Under a kurta it lies close, or it would come through it at every step.
  const crotch = form.body.hip - 0.1 * k;
  const edge = from === null ? 0 : (crotch - from + 0.05) / (crotch - hemY);
  const width = from === null ? [[0, 0.03], [0.35, 0.042], [1, 0.044]] : [[0, 0.005], [edge, 0.007], [edge + 0.22, 0.033], [1, 0.042]];
  addTrousers(mb, form, {
    hem: hemY, waist: 0.28, rng, seat: from === null ? 0.018 : 0.008, cuff: border, fold: 0.0075, wound: true, flat: 0.8, ease: openCurve(width.map(([f, w]) => [f, w * k])),
  });
  // Pleats in front, from the waist to just above the hem.
  const top = from ?? form.y(0.27);
  const waistline = form.y(0.27);
  const bottom = hemY - 0.035 * k;
  const pleats = 5;
  const n = pleats * 3;
  const levels = [0, 0.12, 0.28, 0.45, 0.62, 0.78, 0.9].map((f) => lerp(top, bottom, f));
  levels.push(bottom + border, bottom + border, bottom);
  const outer = levels.map((y) => {
    const f = (waistline - y) / (waistline - bottom);
    return Array.from({ length: n + 1 }, (_, i) => {
      const u = i / n;
      const half = lerp(0.035, 0.085, smoothstep(0, 1, f)) * k;
      const free = from === null ? 1 : smoothstep(from, from - 0.16 * k, y); // pressed flat under the kurta
      const surface = form.trunk(Math.max(y, form.y(-0.03)), 0, lerp(0.004, 0.03, free) * k)[2];
      const height = [0, 0.017, 0.012][i % 3] * lerp(0.4, 1.2, f) * lerp(0.2, 1, free) * k;
      const z = surface + lerp(0.002, 0.012, free) * k + height - 0.014 * k * f;
      return [lerp(-1, 1, u) * half + 0.012 * k * f, y - 0.05 * k * f * Math.abs(lerp(-1, 1, u)) ** 1.5 + 0.03 * k * f, z];
    });
  });
  const count = outer.length;
  veil(mb, outer, {
    slot: (r) => (r >= count - 2 ? SLOT.ACCENT : SLOT.LOWER),
    // It lies on whichever leg is in front: each half follows the leg on its own side. Under a kurta it moves as that does.
    weights: (p) => form.skirtWeights(p, lerp(Math.atan2(p[0], p[2]), clamp(p[0] / (0.07 * k), -0.5, 0.5), from === null ? 1 : smoothstep(from - 0.05 * k, from - 0.2 * k, p[1]))),
    shade: (r, c) => (c % 3 === 0 ? 0.88 : 1), ao: (r, c) => (c % 3 === 0 ? 0.62 : 1), out: () => [0, 0, 1], thickness: 0.005, crosswise: true,
  });
}

// --- loose cloths ---------------------------------------------------------------------------------------------

/** Gamucha hanging over one shoulder, front and back. `over`: thickness of what is worn underneath, by trunk station. */
export function addShoulderCloth(mb, form, { side = 'r', front = 0.4, back = 0.34, half = 0.058, slot = SLOT.DRAPE, over = () => 0.014 }) {
  const s = signOf(side);
  const k = form.k;
  const us = [-1, -0.82, -0.82, -0.5, -0.17, 0.17, 0.5, 0.82, 0.82, 1];
  const wave = (c) => (c > 1 && c < us.length - 2 ? (c % 2 ? 0.0035 : -0.001) : 0) * k;
  const rows = [];
  const outs = [];
  const x = (u, f) => s * (0.094 + u * lerp(half, half * 0.72, f)) * k;
  const n = 7;
  const hang = (t, f, behind) => us.map((u, c) => onTrunk(form, x(u, f), t, over(t, behind ? Math.PI : 0) + 0.009 * k + wave(c), behind));
  for (let i = 0; i < n; i++) {
    rows.push(hang(lerp(front, 0.88, i / (n - 1)), i / (n - 1), false));
    outs.push([0, 0, 1]);
  }
  for (const [lift, forward] of [[0.014, 0.046], [0.024, 0.008], [0.014, -0.034]]) {
    rows.push(us.map((u, c) => onShoulder(form, x(u, 1), lift * k + wave(c), forward * k)));
    outs.push([0.2 * s, 1, forward * 4]);
  }
  for (let i = n - 1; i >= 0; i--) {
    rows.push(hang(lerp(back, 0.88, i / (n - 1)), i / (n - 1), true));
    outs.push([0, 0, -1]);
  }
  const count = rows.length;
  const isStripe = (r) => r === 1 || r === count - 2;
  veil(mb, rows, {
    slot: (r, c) => (c <= 1 || c >= us.length - 2 || isStripe(r) ? SLOT.ACCENT : slot), out: (p, r) => outs[r], thickness: 0.006, start: true,
    weights: (p) => {
      const high = smoothstep(form.y(0.86), form.y(0.96), p[1]) * 0.55;
      return [...form.trunkWeights([s * 0.06 * k, p[1], p[2]]).map(([j, v]) => [j, v * (1 - high)]), [JOINT[`clavicle_${side}`], high]];
    },
    shade: (r, c) => (c % 2 ? 1 : 0.93), ao: (r, c) => (c % 2 ? 1 : 0.86),
  });
}

/**
 * Cloth round the neck with both ends in front (gamucha), or a dupatta with its middle low on the chest and its ends behind.
 * `over`: thickness of what is worn underneath, by trunk station.
 */
export function addNeckCloth(mb, form, { style = 'gamucha', slot = SLOT.DRAPE, end = style === 'gamucha' ? 0.36 : 0.0, half = style === 'gamucha' ? 0.05 : 0.062, over = () => 0.014 }) {
  const k = form.k;
  const us = [-1, -0.84, -0.84, -0.52, -0.18, 0.18, 0.52, 0.84, 0.84, 1];
  const wave = (c) => (c > 1 && c < us.length - 2 ? (c % 2 ? 0.0038 : -0.001) : 0) * k;
  const rows = [];
  const outs = [];
  /** A row lying flat on front or back; `d` 1 when the path runs upwards on this side. */
  const hang = (x, t, f, behind, d) => {
    const seat = -(form.curves.b(-0.05) + over(-0.05, Math.PI) + 0.012 * k);
    rows.push(us.map((u, c) => {
      const p = onTrunk(form, (x - d * u * lerp(half, half * 0.7, f)) * k, Math.max(t, -0.08), over(t, behind ? Math.PI : 0) + 0.009 * k + wave(c), behind);
      if (behind) p[2] = Math.min(p[2], lerp(p[2], seat, smoothstep(0.55, 0.05, t)));
      return [p[0], form.y(t), p[2]];
    }));
    outs.push([0, 0, behind ? -1 : 1]);
  };
  /** Rows across a path that curves round neck or chest. */
  const bent = (points, f) => {
    points.forEach(({ p, out }, i) => {
      const t = vnorm(vsub(points[Math.min(points.length - 1, i + 1)].p, points[Math.max(0, i - 1)].p));
      const o = vnorm(vmad(out, t, -(out[0] * t[0] + out[1] * t[1] + out[2] * t[2])));
      const across = vcross(o, t);
      rows.push(us.map((u, c) => vadd(vmad(p, across, u * half * f * k), vscale(o, wave(c)))));
      outs.push(o);
    });
  };
  if (style === 'gamucha') {
    const x = 0.074;
    const n = 6;
    for (let i = 0; i < n; i++) hang(x, lerp(end, 0.9, i / (n - 1)), i / (n - 1), false, 1);
    const y = form.y(1.02);
    bent([55, 90, 130, 180, 230, 270, 305].map((a) => ({
      p: form.trunk(y + 0.012 * k * Math.max(0, -Math.cos(a * DEG)), a * DEG, 0.028 * k), out: vnorm([Math.sin(a * DEG), 0.55, Math.cos(a * DEG)]),
    })), 0.66);
    for (let i = n - 1; i >= 0; i--) hang(-x, lerp(end + 0.05, 0.9, i / (n - 1)), i / (n - 1), false, -1);
  } else {
    const x = 0.096;
    const down = [end, end + 0.02, lerp(end, 0.88, 0.25), lerp(end, 0.88, 0.5), lerp(end, 0.88, 0.75), 0.88];
    down.forEach((t, i) => hang(x, t, i / 5, true, -1));
    const points = [];
    points.push({ p: onShoulder(form, x * k, 0.024 * k, -0.012 * k), out: [0.25, 1, 0] });
    for (const a of [62, 42, 21, 0, -21, -42, -62]) {
      const t = lerp(0.7, 0.93, (Math.abs(a) / 62) ** 1.5);
      points.push({ p: form.trunk(form.y(t), a * DEG, over(t, 0) + 0.01 * k), out: vnorm([Math.sin(a * DEG), 0.25, Math.cos(a * DEG)]) });
    }
    points.push({ p: onShoulder(form, -x * k, 0.024 * k, -0.012 * k), out: [-0.25, 1, 0] });
    bent(points, 0.74);
    [...down].reverse().forEach((t, i) => hang(-x, t === end ? end + 0.03 : t === end + 0.02 ? end + 0.05 : t, 1 - i / 5, true, 1));
  }
  const n = rows.length;
  veil(mb, rows, {
    slot: (r, c) => (c <= 1 || c >= us.length - 2 || (style === 'gamucha' ? r === 1 || r === n - 2 : r <= 1 || r >= n - 2) ? SLOT.ACCENT : slot),
    out: (p, r) => outs[r], thickness: 0.005, start: true,
    weights: (p, r) => (style !== 'gamucha' && outs[r][2] < -0.9 ? tailWeights(form, p) : form.trunkWeights([p[0] * 0.6, Math.min(p[1], form.y(1.0)), p[2]])),
    shade: (r, c) => (c % 2 ? 1 : 0.93), ao: (r, c) => (c % 2 ? 1 : 0.86),
  });
}

/** Gamucha wound round the head, as many people who work in the sun wear it. */
export function addHeadCloth(mb, form, head, { slot = SLOT.DRAPE }) {
  const n = 18;
  const turns = [[0.052, 0.0, 0.004], [0.06, 0.006, 0.016], [0.076, 0.004, 0.0205], [0.09, -0.002, 0.0185], [0.099, -0.008, 0.013], [0.108, -0.016, 0.004]];
  const rows = turns.map(([y, back, off], r) =>
    angles(n).map((a, k) => {
      const tilt = -0.013 * Math.cos(a);
      const ridge = 0.0028 * Math.cos(3 * a + r * 1.7) + 0.0016 * (k % 2);
      const s = 1 - Math.max(0, y - 0.076) * 5.2;
      const x = Math.sin(a) * (0.0715 * s + off + ridge);
      const z = -0.004 + back + Math.cos(a) * (0.0925 * s + off + ridge);
      return head.out([x, y - tilt * -1 + 0.004, z]);
    }),
  );
  mb.grid(rows, { material: MATERIAL.cloth, slot: (r) => (r === 2 ? SLOT.ACCENT : slot), closed: true, crosswise: true, weights: head.weights, shade: (r, k) => (k % 2 ? 1 : 0.9), ao: (r) => [0.5, 0.9, 1, 1, 0.9, 0.7][r] });
  // Knot on one side.
  const c = head.out([-0.073, 0.063, -0.058]);
  const s = head.shape.scale;
  const knot = [0, 0.35, 0.7, 1].map((v) => angles(7).map((a) => vadd(c, [0.013 * s * Math.sin(a) * Math.sin(v * Math.PI) - 0.004, 0.016 * s * Math.cos(v * Math.PI), 0.013 * s * Math.cos(a) * Math.sin(v * Math.PI)])));
  mb.grid(knot, { material: MATERIAL.cloth, slot, closed: true, weights: head.weights, ao: 0.85, outside: (p) => vsub(p, c) });
}

/** Cap with a visor. */
export function addCap(mb, form, head, { slot = SLOT.DRAPE }) {
  const n = 18;
  const dome = [[0.056, 1.0], [0.075, 1.03], [0.1, 1.01], [0.125, 0.86], [0.144, 0.58], [0.153, 0.28], [0.156, 0.03]];
  const rows = dome.map(([y, f]) => angles(n).map((a) => head.out([Math.sin(a) * 0.0845 * f, y + 0.006 * Math.cos(a), -0.008 + Math.cos(a) * 0.108 * f])));
  const inner = (y, f) => angles(n).map((a) => head.out([Math.sin(a) * 0.0845 * f, y + 0.006 * Math.cos(a), -0.008 + Math.cos(a) * 0.108 * f]));
  rows.unshift(inner(0.072, 0.93), inner(0.057, 0.96));
  const middle = head.out([0, 0.06, -0.008]);
  mb.grid(rows, {
    material: MATERIAL.cloth, slot, closed: true, weights: head.weights, shade: (r) => [0.5, 0.6, 0.85][r] ?? 1, ao: (r) => [0.2, 0.4][r] ?? 1,
    outside: (p, r) => vscale(vsub(p, middle), r === 0 ? -1 : 1),
  });
  const visor = [0, 0.5, 1].map((t) => Array.from({ length: 7 }, (_, i) => {
    const a = lerp(-0.95, 0.95, i / 6);
    return head.out([Math.sin(a) * (0.0835 + 0.01 * t), 0.066 - 0.013 * t * Math.cos(a), -0.008 + Math.cos(a) * 0.106 + 0.058 * t * Math.cos(a) ** 0.8]);
  }));
  const under = [...visor].reverse().map((row) => row.map(([x, y, z]) => [x, y - 0.003, z]));
  mb.grid([...visor, ...under], { material: MATERIAL.cloth, slot, weights: head.weights, shade: (r) => (r < 3 ? 0.9 : 0.55), ao: (r) => (r < 3 ? 1 : 0.4), outside: (p, r) => (r === 2 ? [0, 0, 1] : [0, r < 3 ? 1 : -1, 0]) });
}
