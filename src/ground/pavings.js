// The finishes of the lots between a street and its houses (fronts.js): cement, brick, flags, blocks, asphalt, broken concrete,
// trodden soil. Everything here is MODELLED. Each function covers the ground it is given exactly once; joints, patches and
// holes are cut out of it, so nothing lies in the plane of anything else.
//
// Tone varies from vertex to vertex with the place (wearTone, soilTone), not with the piece, so stains run across joints and
// the same picture never comes back in the same colour.

import { hash, soilTone, wearTone } from './partition.js';
import { cutOut, ragged } from './ragged.js';
import { blob, carve, clearance, split } from './regions.js';
import { cutRect, extent, slices, uvAcross, uvAlong } from './streets.js';

const JOINT = 0.014; // m
const RIM = 0.32; // m: how far grit is thrown out of a hole
const CRUMBS = 0.2; // m: and how far it lies along the edge of a patch
const REPEAT = 4; // m: the concrete_road texture, with a joint at u = 0

const has = (region) => region.length > 0;
/** @param {number} warm how much blue is missing: dust and rust in the pores */
export const grey = (k, warm = 0) => ({ r: k, g: k * (1 - warm * 0.5), b: k * (1 - warm) });
const FILL = { ...grey(0.42, 0.2) };

/** Finishes that are not soil. */
export const isPaved = (lot) => lot.finish !== 'packed' && lot.finish !== 'shoulder';

/** Colours of concrete blocks, whose texture is a warm grey: twice natural grey, red, ochre, dark grey; long faded. */
const BLOCKS = [{ r: 0.88, g: 0.93, b: 0.96 }, { r: 0.8, g: 0.84, b: 0.86 }, { r: 0.94, g: 0.82, b: 0.77 }, { r: 0.94, g: 0.92, b: 0.86 }, { r: 0.7, g: 0.74, b: 0.77 }];

/**
 * @param {{sheets: import('./sheets.js').Sheets, lift: number, lod: 0 | 1 | 2, seams?: (slab: number[][], what: 'crack' | 'soil' | 'dirt') => void,
 *   rims?: (ring: number[][], x: number, z: number, most: number) => void}} env
 *   seams: receives slabs along whose edges a crack runs, soil spills over, or dirt has gathered in the joints
 *   rims: receives the outline of a hole or a patch around (x, z), along which crumbs and soil lie up to `most` metres wide
 * @param {import('./fronts.js').Lot} lot
 * @param {number[][]} loops
 * @param {object} leg
 */
export function lay(env, lot, loops, leg) {
  LAY[lot.finish](env, lot, loops, leg, lot.type === 'grand' || lot.type === 'major');
}

const LAY = {
  /** Cast in panels, all from the same cement; dirt in the joints, here and there a corner broken off or a panel mended. */
  cement(env, lot, loops, leg, big) {
    const { sheets, lift, lod } = env;
    const tone = 0.85 + 0.13 * lot.pick(1);
    const look = { ...grey(tone, 0.05 * lot.pick(2)), field: wearTone };
    if (lod > 0) {
      sheets.region('concrete_road', loops, lift, uvAlong(leg, 1 + 2 * lot.pick(3), 4 * lot.pick(4)), look);
      return;
    }
    // Panels are cast in rows: open joints between the rows, and inside a row the joint of the texture. The broom ran across.
    const along = { form: leg.s, ...fitted(...lengthOf(lot), big ? 2.4 + 1.6 * lot.pick(3) : 1.3 + 1.6 * lot.pick(3)) };
    const across = { form: leg.t, ...fitted(lot.near * lot.side, lot.deep * lot.side, big ? 2.7 + 1.1 * lot.pick(4) : 2.2 + 1.3 * lot.pick(4)) };
    const turned = lot.pick(5) < 0.4;
    const [rows, panels] = turned ? [along, across] : [across, along];
    const uv = turned ? uvAcross : uvAlong;
    const own = (Math.floor(lot.pick(8) * 16777216) + (lot.whole?.k ?? 0)) * 64;
    joints(env, loops, rows, (row, i) => pieces(row, panels, (panel, j, start) => {
      const q = (salt) => hash(own + (i & 63), j & 63, salt);
      const k = q(330) < 0.08 ? 0.88 : 0.965 + 0.05 * q(331);
      const finish = { ...shaded(look, k), tiltX: (q(332) - 0.5) * 0.016, tiltZ: (q(333) - 0.5) * 0.016 };
      if (q(334) < 0.3) env.seams?.(panel, q(334) < 0.07 ? 'crack' : 'dirt');
      const draw = (part) => sheets.region('concrete_road', part, lift, uv(leg, REPEAT - start, REPEAT * q(335)), finish);
      if (q(336) < 0.1) chipped(env, panel, leg, q, draw);
      else mend(env, lot, panel, leg, (i & 15) * 16 + ((j + turnOf(lot)) & 15), draw);
    }));
  },

  /** Tarmac laid to the doorsteps, patched since. */
  asphalt(env, lot, loops, leg) {
    const { sheets, lift, lod } = env;
    const tone = 0.76 + 0.22 * lot.pick(1);
    const look = { ...grey(tone, 0.03 * lot.pick(2)), field: wearTone };
    const uv = uvAlong(leg, 3 * lot.pick(3), 3 * lot.pick(4));
    if (lod > 0) {
      sheets.region('asphalt', loops, lift, uv, look);
      return;
    }
    cells(loops, leg, lot, 5.4, (part, n) => mend(env, lot, part, leg, n, (rest) => sheets.region('asphalt', rest, lift, uv, look)));
  },

  /** Interlocking blocks behind a cement edge, sunken where a pipe was laid. */
  blocks(env, lot, loops, leg) {
    const look = { ...BLOCKS[Math.floor(lot.pick(1) * BLOCKS.length)], field: wearTone };
    laid(env, lot, loops, leg, 'paver', look, 5);
  },

  flags(env, lot, loops, leg) {
    const k = 0.86 + 0.14 * lot.pick(1);
    laid(env, lot, loops, leg, 'stone_paving', { r: k * 0.95, g: k * 0.97, b: k * 0.965, field: wearTone }, 4.8); // the stone of the town is greyer than that of the forecourt
  },

  /** Bricks laid flat, trodden brown and full of dust: the texture shows clean ones in a wall. */
  brick(env, lot, loops, leg) {
    const k = 0.78 + 0.2 * lot.pick(1);
    laid(env, lot, loops, leg, 'brick', { r: k * 0.76, g: k * 0.99, b: k, field: wearTone, nodes: [0, 1, 0.8 + 0.3 * lot.pick(2)], across: leg.t }, 3.4);
  },

  /** Cement that was cast once and has broken up since: slabs that tilt a little, cracks between them, soil where one is gone. */
  broken(env, lot, loops, leg, big) {
    const { sheets, lift, lod } = env;
    const tone = 0.78 + 0.16 * lot.pick(1);
    const look = { ...grey(tone, 0.02 + 0.05 * lot.pick(2)), field: wearTone };
    if (lod > 0) {
      sheets.region('concrete_road', loops, lift, uvAlong(leg, 1, 4 * lot.pick(4)), { ...look, r: look.r * 0.95, g: look.g * 0.93, b: look.b * 0.9 });
      return;
    }
    const size = big ? 3.1 : 2.1;
    uneven(lot, loops, leg.t, leg.s, size, 200, (row, i) => uneven(lot, row, leg.s, leg.t, size, 300 + 17 * (i & 15), (slab, j) => {
      const n = (i & 15) * 16 + (j & 15);
      const q = (salt) => lot.pick(salt + n);
      const fate = q(600);
      if (fate < 0.17) {
        sheets.region('earth', slab, lift, uvAlong(leg), { ...grey(0.86, 0.01), field: soilTone });
        env.seams?.(slab, 'soil');
        return;
      }
      if (fate < 0.62) env.seams?.(slab, 'crack');
      const finish = (k, salt) => ({ ...shaded(look, k), tiltX: (q(salt) - 0.5) * 0.05, tiltZ: (q(salt + 256) - 0.5) * 0.05 });
      const k = fate < 0.27 ? 0.76 : 0.86 + 0.18 * q(900);
      sheets.region('concrete_road', slab, lift, uvAlong(leg, REPEAT * q(1200), REPEAT * q(1500)), finish(k, 2000));
    }));
  },

  /** The shoulder of the pilot street (pilot.js): trodden like bare soil, earth and gravel of the surface kit. */
  shoulder(env, lot, loops, leg) {
    LAY.packed(env, lot, loops, leg, false, 'pilot_shoulder');
  },

  /** Soil trodden hard: paler and smoother along the middle, where people walk. */
  packed(env, lot, loops, leg, _big, material = 'earth') {
    const { sheets, lift, lod } = env;
    const way = wayOf(lot);
    const nodes = [way - 1.4, 0.87, 0, way, 1.02, 0, way + 1.4, 0.87, 0];
    const look = { ...grey(0.98, 0.02 + 0.03 * lot.pick(2)), nodes, across: leg.t, field: soilTone };
    if (lod > 0) {
      sheets.region(material, loops, lift, uvAlong(leg), look);
      return;
    }
    slices(loops, leg.t, [way - 1.4, way, way + 1.4]).forEach((strip) => {
      if (has(strip)) along(strip, leg, lot.s1 - lot.s0 > 10 ? 7.5 : 1000, (part) => sheets.region(material, part, lift, uvAlong(leg), look));
    });
  },
};

/** Where people walk on trodden ground beside a street: distance of the middle of their path from the centre line. */
export function wayOf({ near, deep, side, pick }) {
  return (near + Math.max(1.2, deep - near) * (0.3 + 0.25 * pick(1))) * side;
}

/** A panel that has lost a corner, along a line that is not straight; what is under it shows. */
function chipped({ sheets, lift, seams }, loops, leg, q, draw) {
  const [s0, s1] = [...extent(loops, leg.s)];
  const [t0, t1] = [...extent(loops, leg.t)];
  const [atEnd, atTop] = [q(337) < 0.5, q(338) < 0.5];
  const [a, b] = [0.35 + 0.9 * q(339), 0.35 + 0.9 * q(340)]; // how much is gone of both sides
  const n = 2 + Math.round(1.6 * a);
  const stations = Array.from({ length: n + 1 }, (_, j) => {
    const f = j / n + (j % n ? (0.4 * (q(341 + j) - 0.5)) / n : 0); // 0 where the break begins, 1 beside the corner
    const w = b * (f + (j ? 0.24 * (q(346 + j) - 0.5) : 0));
    return [atEnd ? s1 - a * (1 - f) : s0 + a * (1 - f), atTop ? t1 - w : t0 - 1, atTop ? t1 + 1 : t0 + w];
  });
  const rest = [];
  const gone = cutOut(loops, leg, atEnd ? stations : stations.reverse(), rest);
  for (const part of rest) draw(part);
  for (const part of gone) {
    sheets.region('earth', part, lift, uvAlong(leg), { ...grey(0.84, 0.01), field: soilTone });
    seams?.(part, 'soil');
  }
}

const shaded = (look, k) => ({ ...look, r: Math.min(1, look.r * k), g: Math.min(1, look.g * k), b: Math.min(1, look.b * k) });

/** Something laid in a pattern: a border on the side of the street, a field, and a wound in it. */
function laid(env, lot, loops, leg, material, look, size) {
  const { sheets, lift, lod } = env;
  const uv = lot.pick(5) < 0.5 ? uvAlong(leg, 2 * lot.pick(6), 2 * lot.pick(7)) : uvAcross(leg, 2 * lot.pick(6), 2 * lot.pick(7));
  if (lod > 0) {
    sheets.region(material, loops, lift, uv, look);
    return;
  }
  const [t0, t1] = extent(loops, leg.t);
  const at = (lot.near + 0.18) * lot.side;
  let field = loops;
  if (t0 < at && t1 > at) {
    const [low, high] = slices(loops, leg.t, [at]);
    const [border, rest] = lot.side > 0 ? [low, high] : [high, low];
    if (has(border)) {
      along(border, leg, 1.1, (part, k) => {
        const look = { ...grey(0.76 + 0.16 * lot.pick(160 + k), 0.06), field: wearTone, tiltX: (lot.pick(170 + k) - 0.5) * 0.03 };
        sheets.region('concrete_road', part, lift, uvAlong(leg, 0.4 - k * 1.1 + 2 * lot.pick(150 + k), 0.5), look);
      });
    }
    field = rest;
  }
  if (has(field)) cells(field, leg, lot, size, (part, n) => mend(env, lot, part, leg, n, (rest) => sheets.region(material, rest, lift, uv, look)));
}

/** Trodden into holes: soil mixed with crumbs of what lies around it. */
const HOLLOW = { r: 0.78, g: 0.775, b: 0.78, field: soilTone };

/** One in seven pieces has been opened and closed again with something else, or it has a hole. */
function mend(env, lot, loops, leg, n, draw) {
  const { sheets, lift } = env;
  const event = lot.pick(1200 + n) * sheets.ease; // fewer where there is much of everything
  if (event > 0.15) {
    draw(loops);
    return;
  }
  const [s0, s1] = [...extent(loops, leg.s)];
  const [t0, t1] = [...extent(loops, leg.t)];
  if (s1 - s0 < 0.9 || t1 - t0 < 0.9) {
    draw(loops);
    return;
  }
  const q = (salt) => lot.pick(salt + n);
  const trench = event < 0.06;
  if (!trench && q(1700) < 0.24) {
    hole(env, loops, leg, (s0 + s1) / 2 + (s1 - s0) * 0.3 * (q(1500) - 0.5), (t0 + t1) / 2 + (t1 - t0) * 0.3 * (q(1600) - 0.5), (i) => lot.pick(3000 + n * 16 + i), draw);
    return;
  }
  const w = trench ? 0.36 + 0.2 * q(1300) : (s1 - s0) * (0.3 + 0.3 * q(1300));
  const d = trench ? t1 - t0 + 1 : (t1 - t0) * (0.3 + 0.35 * q(1400));
  const s = s0 + (s1 - s0 - w) * q(1500);
  const t = trench ? t0 - 0.5 : t0 + (t1 - t0 - d) * q(1600);
  const rest = [];
  // Only what has been dug for a pipe has straight edges.
  const stations = trench ? null : ragged((salt) => lot.pick(5000 + n * 401 + salt), s, s + w, t, t + d, 0.36, 0.09, t + d / 2);
  const patch = trench ? [cutRect(loops, leg, s, s + w, t, t + d, rest)].filter(has) : cutOut(loops, leg, stations, rest);
  for (const part of rest) draw(part);
  const kind = q(1700);
  const k = 0.7 + 0.28 * q(1800);
  for (const part of patch) {
    if (kind < 0.24) sheets.region('earth', part, lift, uvAlong(leg), HOLLOW);
    else if (kind < 0.5) sheets.region('asphalt', part, lift, uvAcross(leg, 1, 1), { ...grey(0.85 + k * 0.12, 0.02), field: wearTone });
    else sheets.region('concrete_road', part, lift, uvAcross(leg, 0.5 + 2 * q(1900), 0.4), { ...grey(Math.min(1, k + 0.08), 0.05), field: wearTone });
  }
  if (trench && patch.length) env.seams?.(patch[0], kind < 0.24 ? 'soil' : 'crack');
  if (trench || !env.rims) return;
  // Crumbs and sand gather along the edge of a patch that is whole.
  const ring = [...stations.map(([at, low]) => placed(leg, at, low)), ...stations.map(([at, , high]) => placed(leg, at, high)).reverse()];
  if (ring.every(([x, z]) => clearance(loops, x, z) > 0)) env.rims(ring, ...placed(leg, s + w / 2, t + d / 2), CRUMBS);
}

/** A place given in the frame of a street. */
const placed = (leg, s, t) => [leg.s[0] * (s - leg.s[2]) + leg.t[0] * (t - leg.t[2]), leg.s[1] * (s - leg.s[2]) + leg.t[1] * (t - leg.t[2])];

/** A hole around (s, t) that has filled with soil; grit lies on its rim. Too close to an edge there is none. */
function hole({ sheets, lift, rims }, loops, leg, s, t, pick, draw) {
  const [x, z] = placed(leg, s, t);
  const a = Math.min(0.4 + 0.75 * pick(0), (clearance(loops, x, z) - RIM) / 1.3);
  if (a < 0.26) {
    draw(loops);
    return;
  }
  const w = Math.PI * 2 * pick(1);
  let rest = [loops];
  // Two outlines that overlap make one that is not round.
  for (const [cx, cz, r, n] of [[x, z, a, 9], [x + Math.cos(w) * a * 0.75, z + Math.sin(w) * a * 0.75, a * 0.55, 7]]) {
    const ring = blob(cx, cz, r, r * (0.55 + 0.35 * pick(n)), Math.PI * pick(n + 1), (i) => pick((n + i * 5) & 15), n);
    const next = [];
    for (const part of rest) {
      const inside = carve(part, ring, next);
      if (has(inside)) sheets.region('earth', inside, lift, uvAlong(leg), HOLLOW);
    }
    rest = next;
    rims?.(ring, cx, cz, RIM);
  }
  for (const part of rest) draw(part);
}

/** Cut a region into rows of `size` along a form, starting at `from`, with open joints between them. */
function joints({ sheets, lift }, loops, { form, from, size }, draw) {
  const [lo, hi] = extent(loops, form);
  const first = Math.floor((lo - from) / size);
  const cuts = [];
  for (let k = first + 1; from + k * size < hi; k++) cuts.push(from + k * size - JOINT / 2, from + k * size + JOINT / 2);
  slices(loops, form, cuts).forEach((part, i) => {
    if (!has(part)) return;
    if (i % 2 === 1) sheets.region('earth', part, lift, [1, 0, 0, 0, 1, 0], FILL);
    else draw(part, first + i / 2);
  });
}

/** The same without joints. @param {(part: number[][], index: number, start: number) => void} draw */
function pieces(loops, { form, from, size }, draw) {
  const [lo, hi] = extent(loops, form);
  const first = Math.floor((lo - from) / size);
  const cuts = [];
  for (let k = first + 1; from + k * size < hi; k++) cuts.push(from + k * size);
  slices(loops, form, cuts).forEach((part, i) => {
    if (has(part)) draw(part, first + i, from + (first + i) * size);
  });
}

/** Cut a region across `form` about every `size` metres, never quite parallel: `other` is the form at right angles to it. */
function uneven(lot, loops, other, form, size, salt, draw) {
  const [lo, hi] = [...extent(loops, form)];
  const [p, q] = [...extent(loops, other)];
  const middle = (p + q) / 2;
  const lean = Math.min(0.22, (0.35 * size) / (q - p));
  const first = Math.floor(lo / size);
  let rest = loops;
  for (let k = first + 1; k * size < hi && has(rest); k++) {
    const turn = (lot.pick(salt + (k & 63)) - 0.5) * 2 * lean;
    const at = (k + 0.4 * (lot.pick(salt + 64 + (k & 63)) - 0.5)) * size;
    const l = Math.sqrt(1 + turn * turn);
    const [above, below] = split(rest, (form[0] + turn * other[0]) / l, (form[1] + turn * other[1]) / l, (form[2] - at + turn * (other[2] - middle)) / l);
    if (has(below)) draw(below, k - 1);
    rest = above;
  }
  if (has(rest)) draw(rest, Math.ceil(hi / size) - 1);
}

/** From and to along the street. The shoulder of Grand Road is drawn lot by lot. */
const lengthOf = ({ s0, s1, whole }) => (whole ? [whole.s0, whole.s1] : [s0, s1]);
/** So that the lots along a shoulder, which share everything else, do not have the same holes. */
const turnOf = ({ whole }) => (whole ? (whole.k & 3) * 4 : 0);

/** Where pieces of about `size` metres begin and how large they are, so that a whole number of them fits. */
const fitted = (from, to, size) => ({ from: Math.min(from, to), size: Math.abs(to - from) / Math.max(1, Math.round(Math.abs(to - from) / size)) });

/** Cut a lot into squares of about `size` metres, so that its tone can vary inside. */
function cells(loops, leg, lot, size, draw) {
  pieces(loops, { form: leg.s, ...fitted(...lengthOf(lot), size) }, (row, i) => {
    pieces(row, { form: leg.t, ...fitted(lot.near * lot.side, lot.deep * lot.side, size) }, (part, j) => draw(part, ((i + turnOf(lot)) & 15) * 16 + (j & 15)));
  });
}

/** Cut a region across a leg every `size` metres. */
function along(loops, leg, size, draw) {
  const [lo, hi] = extent(loops, leg.s);
  const first = Math.floor(lo / size);
  const cuts = [];
  for (let k = first + 1; k * size < hi; k++) cuts.push(k * size);
  slices(loops, leg.s, cuts).forEach((part, i) => {
    if (has(part)) draw(part, first + i);
  });
}
