// Small things on tables and carts of street vendors, and the parts from which the stalls are made. No brands, no writing.
// Everything stands on the height `y` it is given.

/** Shows a heap of roundish things 7 cm wide, so it is for heaps; single things are of THING. */
export const GOODS = 'goods';
export const THING = 'plastic';
export const METAL = 'metal_painted';
export const move = (x, y, z) => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z];
export const stretch = (x, y, z, sx, sy, sz) => [sx, 0, 0, x, 0, sy, 0, y, 0, 0, sz, z];
/** Local x along `to - from` in the plane of x and z, y up. */
export const turned = (x, y, z, yaw) => [Math.cos(yaw), 0, Math.sin(yaw), x, 0, 1, 0, y, -Math.sin(yaw), 0, Math.cos(yaw), z];
/** The axis of a lathe laid along +x. */
export const along = (x, y, z) => [0, 1, 0, x, -1, 0, 0, y, 0, 0, 1, z];

const BALL = [[0.72, -0.64], [1, 0], [0.74, 0.68], [0, 1]];
const BEHIND = [[0.85, -0.5], [0.94, 0.35], [0, 1]];
/** Round fruit about its middle. `rough`: only its upper side is seen, or it lies behind others. */
export function ball(mb, x, y, z, r, color, { n = r < 0.06 ? 5 : 6, tall = 1, rough = false } = {}) {
  mb.within(stretch(x, y, z, r, r * tall, r), () => mb.lathe(THING, rough ? BEHIND : BALL, rough ? 4 : n, { color, smooth: true }));
}

/** Four slanting sides and a top. */
export function frustum(mb, material, x, y, z, [ax, az], [bx, bz], h, opts) {
  const at = (sx, sz, top) => [x + sx * (top ? bx : ax), y + (top ? h : 0), z + sz * (top ? bz : az)];
  const ring = [[-1, 1], [1, 1], [1, -1], [-1, -1]];
  ring.forEach(([sx, sz], i) => {
    const [tx, tz] = ring[(i + 1) % 4];
    mb.quad(material, at(sx, sz, false), at(tx, tz, false), at(tx, tz, true), at(sx, sz, true), opts);
  });
  mb.quad(material, ...ring.map(([sx, sz]) => at(sx, sz, true)), opts);
}

/** Heap of loose stuff. `grain`: how many times smaller than an orange its pieces are. */
export function mound(mb, x, y, z, rx, rz, h, color, lod, grain = 3) {
  const profile = lod === 0 ? [[1, 0], [0.93, 0.36], [0.62, 0.8], [0, 1]] : [[1, 0], [0.7, 0.75], [0, 1]];
  // The texture is laid on before the heap is scaled to its size.
  mb.within(stretch(x, y, z, 1 / grain, 1 / grain, rz / rx / grain), () => mb.lathe(GOODS, profile.map(([r, t]) => [r * rx * grain, t * h * grain]), lod === 0 ? 9 : 5, { color, smooth: true }));
}

/** Fruit stacked in layers, those that nobody sees left out. The customers stand on the side of +z. */
export function pile(mb, x, y, z, nx, nz, r, colors, rng, lod, tall = 1) {
  if (lod > 0) {
    const k = Math.min(nx, nz) - 1;
    frustum(mb, GOODS, x, y, z, [nx * r, nz * r], [(nx - k) * r, (nz - k) * r], r * tall * (1.7 + 1.41 * k), { color: colors[0] });
    return;
  }
  const top = Math.min(nx, nz) - 1;
  for (let k = 0; k <= top; k++) {
    const [mx, mz] = [nx - k, nz - k];
    for (let i = 0; i < mx; i++) {
      for (let j = 0; j < mz; j++) {
        if (i > 0 && j > 0 && i < mx - 1 && j < mz - 1 && k < top) continue;
        const front = j === mz - 1 || k === top;
        ball(mb, x + (2 * i - mx + 1) * r, y + r * tall * (0.9 + 1.41 * k), z + (2 * j - mz + 1) * r, r * rng.range(0.94, 1.03), rng.pick(colors), { tall, rough: !front });
      }
    }
  }
}

/** Shallow round basket or tray. */
export function basket(mb, x, y, z, r, h, color, lod, material = 'wood') {
  mb.within(move(x, y, z), () => mb.lathe(material, lod === 0 ? [[r * 0.78, 0], [r, h], [r * 0.94, h], [r * 0.9, h * 0.7]] : [[r * 0.78, 0], [r, h]], lod === 0 ? 9 : 6, { color }));
}

/** String of flowers or beads along points. */
export const garland = (mb, points, r, color, lod) => mb.tube(GOODS, points, r, lod === 0 ? 4 : 3, { color });

/** Garlands that hang over a bar from (x0, z) to (x1, z) at height y. */
export function garlands(mb, x0, x1, y, z, n, drop, colors, rng, lod) {
  const count = lod === 0 ? n : Math.ceil(n / 3);
  for (let i = 0; i < count; i++) {
    const x = x0 + ((x1 - x0) * (i + 0.5)) / count;
    const l = drop * rng.range(0.8, 1.05);
    const w = lod === 0 ? 0.045 : 0.1;
    const points = lod === 0
      ? [[x - w, y - l * 0.75, z], [x - w * 0.9, y - l * 0.3, z + 0.012], [x - w * 0.5, y, z + 0.02], [x + w * 0.5, y, z + 0.02], [x + w * 0.9, y - l * 0.3, z + 0.012], [x + w, y - l * 0.75, z], [x, y - l, z]]
      : [[x, y - l, z], [x, y, z]];
    garland(mb, points, lod === 0 ? 0.021 : 0.045, colors[i % colors.length], lod);
  }
}

/** Glass or plastic jar with a lid. */
export function jar(mb, x, y, z, r, h, color, lid, lod) {
  if (lod > 0) {
    mb.cylinder(THING, x, z, y, y + h, r, r * 0.8, 5, { color });
    return;
  }
  mb.within(move(x, y, z), () => {
    mb.lathe('plastic', [[r * 0.94, 0], [r, 0.02], [r, h * 0.78], [r * 0.74, h * 0.88]], 9, { color, smooth: true });
    mb.lathe('plastic', [[r * 0.8, h * 0.86], [r * 0.8, h], [0, h + 0.004]], 9, { color: lid });
  });
}

/** Folded cloths on top of each other. */
export function cloths(mb, x, y, z, [w, d], n, colors, rng, lod) {
  if (lod > 0) {
    mb.box('fabric', x - w / 2, y, z - d / 2, x + w / 2, y + n * 0.036, z + d / 2, { color: colors[0], faces: 'xXyzZ' });
    return;
  }
  for (let i = 0; i < n; i++) {
    const [a, b] = [rng.range(-0.012, 0.012), rng.range(-0.012, 0.012)];
    mb.box('fabric', x + a - w / 2, y + i * 0.036, z + b - d / 2, x + a + w / 2, y + i * 0.036 + 0.031, z + b + d / 2, { color: rng.pick(colors), faces: 'xXyzZ' });
  }
}

/** Sea shell lying on its side: `s` long, its point towards the yaw. */
export function conch(mb, x, y, z, s, yaw, color) {
  mb.within(turned(x, y + s * 0.3, z, yaw), () => mb.within(along(-s * 0.5, 0, 0), () => mb.lathe(THING, [[0, 0], [0.13 * s, 0.1 * s], [0.31 * s, 0.38 * s], [0.27 * s, 0.6 * s], [0.12 * s, 0.82 * s], [0, s]], 7, { color, smooth: true })));
}

/** Rod along x with bangles on it. */
export function bangles(mb, x0, x1, y, z, r, colors, rng, lod) {
  const n = lod === 0 ? 5 : 1;
  const step = (x1 - x0) / n;
  for (let i = 0; i < n; i++) {
    const profile = [[r, 0], [r, step - (lod === 0 ? 0.006 : 0)]];
    if (i === 0) profile.unshift([0, 0]);
    if (i === n - 1) profile.push([0, step]);
    mb.within(along(x0 + i * step, y, z), () => mb.lathe(THING, profile, lod === 0 ? 7 : 5, { color: rng.pick(colors) }));
  }
}

/** Hand of bananas: curved, tips down. */
export function bananas(mb, x, y, z, yaw, rng, lod) {
  mb.within(turned(x, y, z, yaw), () => {
    if (lod > 0) {
      frustum(mb, THING, 0, 0, 0, [0.11, 0.08], [0.05, 0.04], 0.13, { color: 0xddb53a });
      return;
    }
    for (let i = 0; i < 5; i++) {
      const a = (i - 2) * 0.27;
      mb.tube(THING, [[a * 0.16, 0.14, -0.05], [a * 0.32, 0.115, 0.03], [a * 0.42, 0.012, 0.085]], [0.013, 0.021, 0.008], 4, { color: rng.pick([0xe2bb3d, 0xd9ae35, 0xe8c64c]) });
    }
  });
}

/** Tea kettle. */
export function kettle(mb, x, y, z, yaw, lod) {
  mb.within(turned(x, y, z, yaw), () => {
    mb.lathe('metal_bare', [[0.1, 0], [0.12, 0.05], [0.105, 0.13], [0.05, 0.165], [0.05, 0.175], [0, 0.2]], lod === 0 ? 10 : 5, { smooth: true });
    if (lod > 0) return;
    mb.tube('metal_bare', [[0.1, 0.05, 0], [0.16, 0.09, 0], [0.195, 0.16, 0]], [0.02, 0.014, 0.009], 5);
    mb.tube('metal_bare', [[-0.08, 0.13, 0], [-0.09, 0.22, 0], [0, 0.27, 0], [0.09, 0.22, 0], [0.07, 0.14, 0]], 0.007, 4);
  });
}

/** Cloth over (u, v) from 0 to 1, front face up. */
export function sheet(mb, at, nu, nv, color, paint = null) {
  const e = 1e-3;
  const normal = (u, v) => {
    const [a, b, c, d] = [at(u - e, v), at(u + e, v), at(u, v - e), at(u, v + e)];
    const [p, q] = [[b[0] - a[0], b[1] - a[1], b[2] - a[2]], [d[0] - c[0], d[1] - c[1], d[2] - c[2]]];
    const n = [q[1] * p[2] - q[2] * p[1], q[2] * p[0] - q[0] * p[2], q[0] * p[1] - q[1] * p[0]];
    const l = Math.hypot(...n);
    return n[1] < 0 ? n.map((c1) => -c1 / l) : n.map((c1) => c1 / l);
  };
  for (let i = 0; i < nu; i++) {
    const [positions, normals, uvs, indices] = [[], [], [], []];
    for (let j = 0; j <= nv; j++) {
      for (const k of [i, i + 1]) {
        const p = at(k / nu, j / nv);
        positions.push(...p);
        normals.push(...normal(k / nu, j / nv));
        uvs.push(p[0], -p[2]);
      }
      if (j > 0) {
        const q = j * 2;
        indices.push(q, q + 1, q - 2, q + 1, q - 1, q - 2);
      }
    }
    mb.emit('fabric', { positions, normals, uvs, indices }, { color: paint ? paint[i % paint.length] : color });
  }
}

/** Thin sheet: upper face with its corners counter-clockwise from above, the same from below, and its edges unless it has no thickness. */
export function plate(mb, material, top, thick, opts) {
  const low = top.map(([x, y, z]) => [x, y - thick, z]);
  mb.quad(material, ...top, opts);
  mb.quad(material, low[3], low[2], low[1], low[0], { ...opts, ao: 0.65 });
  if (thick > 0) top.forEach((_, i) => mb.quad(material, low[i], low[(i + 1) % 4], top[(i + 1) % 4], top[i], opts));
}
