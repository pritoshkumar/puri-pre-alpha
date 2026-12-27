// Plain masonry shared by several places: compound walls with openings, flat-roofed one-storey buildings, sheet-metal sheds.

import { closestOnLine, minAreaRect, pointInPolygon, withWinding } from '../shared/polygon.js';
import { drawnAs } from '../shared/tree_models.js';
import { Rng } from '../shared/rng.js';
import { arcOf, dist, Frame, moulded, offsetLine, skin } from './geom.js';
import { merlons } from './ornament.js';
import { limeWear } from './wear.js';

/**
 * Rendered and painted wall along a closed outline with openings, its outer face on the outline.
 * @param {import('./work.js').Work} work
 * @param {{ring: Array<[number, number]>, openings?: Array<{at: [number, number], half: number}>, y: number, coping: number, top?: number,
 *   thickness: number, color: number, band?: number, tag?: string}} o
 *   coping: height of the wall; top: tips of the battlements above it, when there are any
 */
export function compoundWall(work, { ring, openings = [], y, coping, top, thickness, color, band, tag = 'wall' }) {
  const { lod, mb } = work;
  const material = 'plaster';
  const wear = (column) => (lod === 0 ? limeWear(work.landmark.id, { column, patchy: column < Infinity }) : null);
  const cuts = openings.map(({ at, half }) => ({ s: closestOnLine(...at, ring, true).along, half })).sort((a, b) => a.s - b.s);
  const lines = cuts.length ? cuts.map((c, i) => arcOf(ring, c.s + c.half, cuts[(i + 1) % cuts.length].s - cuts[(i + 1) % cuts.length].half)) : [[...ring, ring[0]]];
  const closed = !cuts.length;
  for (const line of lines) {
    const back = closed ? ringLine(offsetLine(ring, -thickness)) : offsetLine(line, -thickness, false);
    // Foot, field and coping one by one: only the field is cut into narrow columns, on which dirt runs down unevenly.
    const pieces = lod === 0
      ? [
          [Infinity, [[0.1, 0, 0.55, 0.7], [0.1, 0.4, 1, 0.4], [0, 0.48, 0.8, 0.5]]],
          [2.4, [[0, 0.48, 0.8, 0.8], [0, 1.2, 1, 0.12], [0, coping - 0.62, 0.9, 0.8]]],
          [Infinity, [[0, coping - 0.62], [0.07, coping - 0.56, 0.75], [0.07, coping - 0.4], [0.02, coping - 0.36, 0.7], [0.02, coping - 0.22], [0.12, coping - 0.16, 0.7], [0.12, coping, 1, 0.3]]],
        ]
      : [[Infinity, [[0.06, 0, 0.55], [0.06, 0.45], [0, 0.5, 0.85], [0, coping - 0.2], [0.1, coping]]]];
    for (const [column, face] of pieces) {
      const outside = closed ? moulded(ring, face, { y }).map((l) => ({ ...l, ring: ringLine(l.ring) })) : moulded(line, face, { closed: false, y });
      skin(mb, material, outside, { closed: false, color, wear: wear(column) });
    }
    if (band && lod < 2) {
      // Painted stripe under the coping.
      const at = lod === 0 ? 0.074 : 0.09;
      const stripe = (d) => (closed ? ringLine(offsetLine(ring, d)) : offsetLine(line, d, false));
      mb.walls(material, stripe(at), y + coping - 0.56, y + coping - 0.38, { closed: false, color: band });
    }
    mb.walls(material, back.slice().reverse(), y, y + coping, { closed: false, color, aoBottom: 0.55 });
    const crown = lod === 0 ? 0.12 : 0.1;
    const lip = closed ? ringLine(offsetLine(ring, crown)) : offsetLine(line, crown, false);
    for (let i = 0; i + 1 < lip.length; i++) mb.quad(material, [lip[i + 1][0], y + coping, lip[i + 1][1]], [lip[i][0], y + coping, lip[i][1]], [back[i][0], y + coping, back[i][1]], [back[i + 1][0], y + coping, back[i + 1][1]], { color });
    for (const [end, dir] of closed ? [] : [[0, 1], [line.length - 1, -1]]) {
      // End of the wall in an opening, mostly covered by the gatehouse.
      const [p, q] = dir > 0 ? [line[end], back[end]] : [back[end], line[end]];
      mb.quad(material, [p[0], y, p[1]], [q[0], y, q[1]], [q[0], y + coping, q[1]], [p[0], y + coping, p[1]], { color, ao: 0.8 });
    }
    if (top) {
      if (lod < 2) merlons(mb, material, line, { y: y + coping, height: top - coping, width: 0.62, pitch: 0.86, thickness: 0.34, old: 0.5, lod, color, wear: wear(Infinity) });
      else {
        const crest = y + coping + 0.72 * (top - coping);
        const rear = closed ? ringLine(offsetLine(ring, -0.35)) : offsetLine(line, -0.35, false);
        mb.walls(material, line, y + coping, crest, { closed: false, color });
        mb.walls(material, rear.slice().reverse(), y + coping, crest, { closed: false, color });
        for (let i = 0; i + 1 < line.length; i++) mb.quad(material, [line[i + 1][0], crest, line[i + 1][1]], [line[i][0], crest, line[i][1]], [rear[i][0], crest, rear[i][1]], [rear[i + 1][0], crest, rear[i + 1][1]], { color });
      }
    }
    for (let i = 0; i + 1 < line.length; i++) work.solid(tag, withWinding([line[i], line[i + 1], back[i + 1], back[i]]), y, y + (top ?? coping));
  }
}
const ringLine = (ring) => [...ring, ring[0]];

/**
 * One-storey building with a flat roof on any outline, doors and small windows shut.
 * @param {{ring: Array<[number, number]>, y: number, height: number, color: number, key: string, bare?: boolean, tag?: string}} o
 *   bare: no openings (walls nobody can see)
 */
export function flatBlock(work, { ring: outline, y, height: h, color, key, bare = false, tag = 'building' }) {
  const { lod, mb } = work;
  const ring = withWinding(outline);
  const levels = moulded(ring, lod === 0
    ? [[0.06, 0, 0.55], [0.06, 0.4], [0, 0.46, 0.8], [0, h - 0.72], [0.22, h - 0.68, 0.6], [0.22, h - 0.56], [0.02, h - 0.52, 0.8], [0.02, h]]
    : lod === 1 ? [[0, 0, 0.6], [0, h - 0.68], [0.2, h - 0.6, 0.75], [0.02, h - 0.5], [0.02, h]] : [[0, 0, 0.6], [0, h]], { y });
  skin(mb, 'plaster_stained', levels, { color, origin: y });
  mb.cap('roof_terrace', [levels.at(-1).ring], y + h, {});
  work.solid(tag, ring, y, y + h);
  if (bare || lod === 2) return;
  const rng = new Rng(key, 'openings');
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length];
    const l = dist(p, q);
    const n = Math.floor((l - 1.2) / 2.6);
    if (n < 1) return;
    const [tx, tz] = [(q[0] - p[0]) / l, (q[1] - p[1]) / l];
    const door = rng.int(0, n - 1);
    for (let k = 0; k < n; k++) {
      const s = l / 2 + (k - (n - 1) / 2) * 2.6;
      // Local x runs to the right for someone in front, z outwards.
      mb.push([-tx, 0, tz, p[0] + tx * s, 0, 1, 0, y, -tz, 0, -tx, p[1] + tz * s]);
      const out = lod === 0 ? 0.012 : 0.01;
      if (k === door) {
        const paint = rng.pick([0x5f7f86, 0x8a5a3c, 0x77705c]);
        mb.quad('wood_painted', [-0.5, 0.12, out], [0.5, 0.12, out], [0.5, 2.15, out], [-0.5, 2.15, out], { color: paint, ao: 0.85 });
        if (lod === 0) for (const [x0, x1, y0, y1] of [[-0.62, -0.5, 0, 2.27], [0.5, 0.62, 0, 2.27], [-0.5, 0.5, 2.15, 2.27]]) mb.box('plaster', x0, y0, 0, x1, y1, 0.07, { faces: 'xXyz', color: 0xe9dfc9 });
      } else if (h > 2.6) {
        mb.quad('interior_dark', [-0.4, 1.15, out], [0.4, 1.15, out], [0.4, 2.1, out], [-0.4, 2.1, out], {});
        if (lod === 0) {
          mb.box('plaster', -0.55, 2.1, 0, 0.55, 2.2, 0.16, { faces: 'xXyYz', color: 0xe9dfc9 });
          for (const x of [-0.2, 0, 0.2]) mb.box('metal_painted', x - 0.012, 1.15, 0.01, x + 0.012, 2.1, 0.035, { faces: 'xXz', color: 0x4e5a58 });
        }
      }
      mb.pop();
    }
  });
}

/**
 * Open shed: sheet-metal gable roof on slender posts, along the longer side of the outline.
 * @param {{ring: Array<[number, number]>, y: number, eave: number, ridge: number, color: number, pitch?: number, tag?: string}} o
 */
export function openShed(work, { ring, y, eave, ridge, color, pitch = 5.2, tag = 'shed' }) {
  const { lod, mb } = work;
  const { frame, halfLong, halfShort } = longFrame(ring);
  const posts = [];
  mb.within(frame.matrix(y), () => {
    const [X, Z] = [halfLong, halfShort];
    const thick = 0.05;
    for (const s of [1, -1]) {
      mb.quad('metal_sheet', [-s * X, eave, s * Z], [s * X, eave, s * Z], [s * X, ridge, 0], [-s * X, ridge, 0], { color });
      mb.quad('metal_sheet', [s * X, eave - thick, s * Z], [-s * X, eave - thick, s * Z], [-s * X, ridge - thick, 0], [s * X, ridge - thick, 0], { color, ao: 0.45 });
      mb.quad('metal_sheet', [-s * X, eave - thick, s * Z], [s * X, eave - thick, s * Z], [s * X, eave, s * Z], [-s * X, eave, s * Z], { color });
      for (const e of [1, -1]) {
        // Edge of the sheets at the gable ends.
        const [low, high] = [[e * X, eave, s * Z], [e * X, ridge, 0]];
        const under = ([x, h, z]) => [x, h - thick, z];
        const around = [under(low), under(high), high, low];
        mb.face('metal_sheet', e * s > 0 ? around : around.reverse(), { color });
      }
    }
    const n = Math.max(2, Math.round((2 * X - 1) / pitch) + 1);
    for (let k = 0; k < n; k++) {
      const x = -X + 0.5 + (k * (2 * X - 1)) / (n - 1);
      for (const s of [1, -1]) {
        posts.push([x, s * (Z - 0.4)]);
        if (lod < 2) mb.tube('metal_painted', [[x, 0, s * (Z - 0.4)], [x, eave + 0.05, s * (Z - 0.4)]], 0.07, lod === 0 ? 8 : 4, { color: 0x8a8f8c });
      }
      if (lod === 0) {
        // Truss: tie beam and two struts.
        mb.box('metal_painted', x - 0.035, eave - 0.02, -Z + 0.35, x + 0.035, eave + 0.08, Z - 0.35, { color: 0x8a8f8c });
        for (const s of [1, -1]) mb.tube('metal_painted', [[x, eave + 0.05, s * Z * 0.45], [x, (eave + ridge) / 2 + (ridge - eave) * 0.02, s * Z * 0.45]], 0.03, 4, { color: 0x8a8f8c });
        mb.tube('metal_painted', [[x, eave + 0.05, 0], [x, ridge - 0.06, 0]], 0.03, 4, { color: 0x8a8f8c });
      }
    }
    if (lod === 0) mb.box('metal_sheet', -X, ridge - 0.02, -0.18, X, ridge + 0.03, 0.18, { color });
  });
  for (const p of posts) work.post(`${tag}-post`, ...frame.out(p), 0.09, y, y + eave);
  work.solid(`${tag}-roof`, [[-halfLong, -halfShort], [halfLong, -halfShort], [halfLong, halfShort], [-halfLong, halfShort]], y + eave - 0.06, y + eave + 0.1, frame);
}

/** Smallest rectangle around an outline: frame with x along its longer side. */
export function longFrame(ring) {
  const { center, axis: [ax, az], halfLong, halfShort } = minAreaRect(ring);
  return { frame: new Frame(center[0], center[1], -az, ax), halfLong, halfShort };
}

/** Trees scattered over ground that nobody walks on, clear of buildings. Plants are drawn by the coast module's prototypes. */
export function scatterTrees(work, { ring, avoid, key, count, spacing, margin, kinds }) {
  const rng = new Rng(key, 'trees');
  const xs = ring.map((p) => p[0]);
  const zs = ring.map((p) => p[1]);
  const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  const placed = [];
  for (let tries = 0; tries < count * 14 && placed.length < count; tries++) {
    const [x, z] = [rng.range(x0, x1), rng.range(z0, z1)];
    const [kind, scale] = rng.pick(kinds);
    const [size, turn, variant] = [rng.range(...scale), rng.range(0, Math.PI * 2), rng.int(0, 2)];
    if (!pointInPolygon(x, z, [ring]) || closestOnLine(x, z, ring, true).dist < margin) continue;
    if (placed.some((t) => Math.hypot(t.x - x, t.z - z) < spacing)) continue;
    if (avoid.some((r) => pointInPolygon(x, z, [r]) || closestOnLine(x, z, r, true).dist < 2.2)) continue;
    placed.push({ x, z });
    const y = work.ground(x, z);
    work.instances.push({ ...drawnAs(kind, variant, size), x, y, z, yaw: turn });
    work.post('tree', x, z, 0.22 * size, y, y + 3);
  }
}
