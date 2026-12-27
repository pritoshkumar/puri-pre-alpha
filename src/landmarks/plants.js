// Hedges and shrubs at the foot of the temple wall, drawn with cards of the leaf material.

const LEAVES = Object.freeze([0x7f9a52, 0x8fa85c, 0x6f8a4a]);
const BLOSSOM = Object.freeze([0xf0e6b8, 0xe3a6b4, 0xe8b95a]);

/** Closed mass of leaves on an outline that is a band. Along u = 0 the leaf texture has no gaps. */
export function leafy(mb, ring, y0, y1, color) {
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length];
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (l < 1e-3) return;
    mb.quad('leaf', [q[0], y0, q[1]], [p[0], y0, p[1]], [p[0], y1, p[1]], [q[0], y1, q[1]], { color, uv: [[0, 0], [0, l], [0, l + 0.3], [0, 0.3]], aos: [0.45, 0.45, 0.85, 0.85] });
  });
  // The top as cross strips: the two long sides have the same number of points.
  const n = ring.length / 2;
  for (let i = 0; i + 1 < n; i++) {
    const [a, b, c, d] = [ring[i], ring[i + 1], ring[2 * n - 2 - i], ring[2 * n - 1 - i]];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    mb.quad('leaf', [a[0], y1, a[1]], [d[0], y1, d[1]], [c[0], y1, c[1]], [b[0], y1, b[1]], { color, uv: [[0, 0], [0, 0.6], [0, l + 0.6], [0, l]] });
  }
}

/**
 * Leafy twigs as single cards. Each stands on `foot`, grows along `dir` for `length` metres and is `width` wide along `side`; its light
 * comes from `normal`, the direction in which the plant's surface looks there, so that a hedge is lit as one body.
 * @param {Array<{foot: number[], dir: number[], side: number[], length: number, width: number, normal: number[], light: number, v: number, u?: number}>} cards
 */
function twigs(mb, cards, color) {
  const g = { positions: [], normals: [], uvs: [], tints: [], indices: [] };
  for (const { foot, dir, side, length, width, normal, light, v, u = 0 } of cards) {
    const base = g.positions.length / 3;
    const len = Math.hypot(...normal);
    for (const [s, t] of [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 1]]) {
      for (let k = 0; k < 3; k++) g.positions.push(foot[k] + dir[k] * length * t + side[k] * width * s);
      g.normals.push(normal[0] / len, normal[1] / len, normal[2] / len);
      g.uvs.push(u + width * s, v + length * t);
      const tone = 255 * light * (0.72 + 0.28 * t);
      g.tints.push(tone, tone, tone * 0.96, 255 * (0.6 + 0.4 * t));
    }
    // Wound so that the side the light sees is the front.
    const front = (side[1] * dir[2] - side[2] * dir[1]) * normal[0] + (side[2] * dir[0] - side[0] * dir[2]) * normal[1] + (side[0] * dir[1] - side[1] * dir[0]) * normal[2] > 0;
    g.indices.push(...(front ? [base, base + 1, base + 2, base, base + 2, base + 3] : [base, base + 2, base + 1, base, base + 3, base + 2]));
  }
  if (cards.length) mb.emit('leaf', g, { color });
}

/** Twigs over the outside and the top of a clipped hedge; its back is towards the wall, where nobody walks. */
export function clippedTwigs(mb, rng, line, half, y0, y1) {
  const cards = [];
  const PITCH = 0.27;
  for (let i = 0; i + 1 < line.length; i++) {
    const [p, q] = [line[i], line[i + 1]];
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (l < 0.05) continue;
    const [tx, tz] = [(q[0] - p[0]) / l, (q[1] - p[1]) / l];
    const [nx, nz] = [tz, -tx]; // out, away from the wall
    const n = Math.max(1, Math.round(l / PITCH));
    for (let k = 0; k < n; k++) {
      const s = ((k + rng.float()) / n) * l;
      // [out from the middle, height of the foot, lean outwards, how much its light comes from above]
      for (const [out, foot, lean, up] of [[half - 0.06, y0 - 0.02, 0.12, 0.1], [half - 0.05, y0 + 0.24, 0.1, 0.35], [half - 0.1, y1 - 0.3, 0.3, 0.9], [0.02, y1 - 0.24, 0.55, 2.5]]) {
        const d = out + rng.range(-0.05, 0.05);
        const yaw = rng.range(-0.6, 0.6);
        const roll = rng.range(-0.45, 0.45);
        const side = [tx * Math.cos(yaw) + nx * Math.sin(yaw), Math.sin(roll) * 0.6, tz * Math.cos(yaw) + nz * Math.sin(yaw)];
        const leans = lean + rng.range(-0.1, 0.2);
        const dir = [nx * leans - tx * roll * 0.6, 1, nz * leans - tz * roll * 0.6].map((v) => v / Math.hypot(leans, 1, roll * 0.6));
        cards.push({
          foot: [p[0] + tx * s + nx * d, foot + rng.range(-0.03, 0.04), p[1] + tz * s + nz * d],
          dir, side,
          length: rng.range(0.3, 0.36), width: rng.range(0.4, 0.52),
          normal: [nx + tx * roll, up, nz + tz * roll],
          light: rng.range(0.62, 1), v: rng.range(0, 2),
        });
      }
    }
  }
  twigs(mb, cards, 0x9db566);
}

/** A patch of the leaf texture without gaps, on the twig itself. */
const OPAQUE = [[-0.015, 0.1], [0.015, 0.1], [0.015, 0.13], [-0.015, 0.13]];

/** Loose shrub: twigs that spread from its foot. blooms: how many of them are in flower. */
export function shrub(mb, rng, x, y, z, h, lod, { blooms = 0.45, leaves = LEAVES } = {}) {
  const color = rng.pick(leaves);
  const flower = rng.chance(blooms) ? rng.pick(BLOSSOM) : null;
  const compound = rng.chance(0.4) ? 1 : 0; // the other half of the leaf texture: feathered leaves
  const count = lod === 0 ? 10 : 4;
  const turn = rng.range(0, 6.28);
  const cards = [];
  for (let k = 0; k < count; k++) {
    const a = turn + k * 2.39996;
    const lean = 0.25 + 0.75 * ((k + 0.5) / count);
    const out = [Math.sin(a), Math.cos(a)];
    const length = h * rng.range(0.75, 1.05) * (1.1 - 0.35 * lean);
    const r = lod === 0 ? 0.05 : 0.02;
    cards.push({
      foot: [x + out[0] * r, y, z + out[1] * r],
      dir: [out[0] * lean, 1, out[1] * lean].map((v) => v / Math.hypot(lean, 1)),
      side: [Math.cos(a), 0, -Math.sin(a)],
      length, width: Math.min(0.9, length * rng.range(0.85, 1.1) * (lod ? 1.3 : 1)),
      normal: [out[0], 0.9, out[1]], light: rng.range(0.7, 1), v: rng.range(0, 2), u: compound,
    });
    if (flower && lod === 0 && k % 2 === 0) {
      const at = cards.at(-1);
      const [fx, fy, fz] = [0, 1, 2].map((i) => at.foot[i] + at.dir[i] * length * 0.88);
      const s = 0.05;
      // A blossom of five petals the size of a hand is one small tile, tilted out and up.
      const [ex, ez] = [out[0] * s, out[1] * s];
      mb.quad('leaf', [fx + ex - ez, fy - s * 0.5, fz + ez + ex], [fx + ex + ez, fy - s * 0.5, fz + ez - ex], [fx - ex + ez, fy + s, fz - ez - ex], [fx - ex - ez, fy + s, fz - ez + ex], { color: flower, uv: OPAQUE });
    }
  }
  twigs(mb, cards, color);
}
