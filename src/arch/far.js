// LOD 1 and 2. The same solid shape, colours and openings as close by, drawn with flat shapes. At LOD 1 every window stands in
// its place with its frame, its sill and two halves in different tones, below its sunshade, and shops have their boards and
// awnings. At LOD 2, beyond some 240 m, a window is still five pixels wide: the rows of windows, the shade of balconies, the
// shop fronts and the boards above them stay, only with neighbouring windows drawn as one where a building has more of them
// than the budget allows. LOD 2 uses opaque materials only: every further render pass would cost a draw call for each tile.
//
// Openings are not cut into the walls. They float in front of them, far enough for the depth buffer at that distance.

import { signedArea } from '../shared/polygon.js';
import { Rng } from '../shared/rng.js';
import { triangulate } from '../shared/triangulate.js';
import { D, F, L, R, T, average, mix, shade } from './pen.js';
import { Porch } from './light.js';
import { crossesItself } from './plan.js';
import { FAR_COST, drawBoxes, drawLeanTo, drawPitched, drawTerrace, drawThings } from './roof.js';
import { mouldOf, slit, washing } from './elements.js';
import { GLASS, doorSkin, meanOf, pair, surround } from './flat.js';
import { layoutOf } from './layout.js';
import { roofEdge, secondColour } from './near.js';
import { drawGlance } from './goods.js';
import { drawBoardFlat, footTone, toneOfBoard } from './boards.js';
import { drawForecourtFar } from './shopfront.js';
import { drawStairsFlat, gateOf } from './stairs.js';
import { BRICK } from './skin.js';
import { drawMark, mended } from './weather.js';

const WHITE = 0xffffff;
const MUD = 0x8f7a5c;
/** Distance of the flat openings from the wall at LOD 1: 4 cm in front of the mapped outline. */
const OFF = 0.11;

/** What lies in the shade of a slab: wall and glass alike. */
const SHADE = 0x6f6a62;
/** Seen through a railing on a roof. */
const SKY = 0xa9b9c2;
/** Aged plaster over a whole wall: the texture is three metres high and stretches to the storeys. */
const layAll = (p, mass) => ({ v0: mass.y[0], vs: Math.max(0.72, Math.min(1.25, (3 * p.levels) / (mass.y[p.levels] - mass.y[0]))) });

/** Storeys of a wall that wear the same skin, from bottom to top: [k0, k1, skin]. */
function runsOf(p, s) {
  const out = [];
  for (let k = s.k0; k < s.k1; k++) {
    const skin = p.skinOf(s, k);
    const last = out[out.length - 1];
    if (last && last[2].m === skin.m && last[2].c === skin.c) last[1] = k + 1;
    else out.push([k, k + 1, skin]);
  }
  return out;
}

/**
 * @param {number} detail 0 normally; large buildings leave out, one after the other: 1 slats, posts and goods, 2 the second tone
 *   and the shades of windows on side walls, 3 those of the street front, 4 the frames of windows on side walls, 5 all frames
 */
export function drawMiddle(pen, plan, p, mass, strips, roof, detail, signs) {
  const { look, palette } = p;
  const { front } = mass;
  const near = detail === 0;
  const facing = (s) => s.main || s.kind === 'front';
  const solidRail = look.rail === 'wall' || look.rail === 'baluster';
  /** Through railings on the roof one sees the inside of the parapets behind. */
  const airy = near && ['rail', 'baluster', 'pierced'].includes(look.parapet);
  const lay = layAll(p, mass);
  /** Do windows of a wall have a frame, and two tones? */
  const framed = (s) => detail < (facing(s) ? 5 : 4);
  const double = (s) => detail < (facing(s) ? 3 : 2);
  /** Upright stretch of wall in its skin. */
  const field = (skin, x0, x1, y0, y1, c, lo, hi, cTop) => {
    if (skin.m === 'plaster_stained') pen.lay(lay);
    pen.front(skin.m, x0, x1, y0, y1, 0, c, lo, hi, cTop);
    pen.lay(null);
  };

  for (const s of strips) {
    pen.frame(s.f);
    const runs = runsOf(p, s);
    const high = runs[runs.length - 1][2];
    const top = s.rail ? s.y1 + p.cap : s.y1;
    const mould = mouldOf(high.c, p.wear(s));
    const visible = s.seen || s.partly;
    if (!visible) {
      runs.forEach(([k0, k1, skin], i) => field(skin, 0, s.L, i === 0 ? s.y0 : mass.y[k0], mass.y[k1], skin.c, i === 0 ? 0.62 : 0.9, 0.95));
      if (s.rail) {
        pen.front(high.smooth, s.rail[0], s.rail[1], s.y1, top, 0, high.edge, 0.95, 0.95, mould);
        if (airy) pen.back(high.smooth, s.rail[0], s.rail[1], s.y1, top, -0.12, high.edge, 0.8);
      }
      if (detail < 2) marks(s, runs);
      continue;
    }
    const low = runs[0][2];
    const c = low.c;
    const trim = p.trimColour(s);
    const grounded = s.k0 === 0;
    const notch = s.main && grounded && front.kind !== 'shops' ? front.notch : null;
    const clad = p.clad !== null && s.main && grounded && front.kind !== 'verandah' ? p.clad : null;
    const tiles = { kind: 'tiles', m: 'tile_wall', c: clad };

    // Body, with the verandah really hollowed out: its shadow is what one sees of a house from afar.
    // The largest buildings draw plain walls from the ground to the top in one.
    const joined = detail > 4 && !facing(s);
    const foot = grounded && !joined ? mass.y[0] : s.y0;
    if (foot > s.y0) pen.front(p.plinthSkin, s.e0, s.e1, s.y0, foot, s.inset, p.plinthSkin === 'plaster' ? mix(palette.base, MUD, 0.3) : WHITE, 0.45, 0.9);
    let up = foot;
    if (notch) {
      up = notch.head;
      const [c0, skin0] = clad === null ? [mix(c, MUD, 0.1), low] : [clad, tiles];
      // A painted dado runs on beside the verandah and on the wall behind its posts.
      const dado = clad === null && p.dado > 0 && low.kind === 'paint' && detail < 3;
      for (const [a, b] of [[0, notch.x0], [notch.x1, s.L]]) {
        const y = dado && b - a > (near ? 0.1 : 0.5) ? foot + p.dado : foot;
        if (y > foot) field(skin0, a, b, foot, y, palette.base, 0.85, 0.95);
        field(skin0, a, b, y, up, c0, 0.85, 0.95);
      }
      hollow(s, notch, foot, low.flat, dado);
    } else if (clad !== null) {
      up = mass.y[1];
      field(tiles, 0, s.L, foot, up, clad, 0.86, 0.95);
    }
    if (grounded && up === foot && p.dado > 0 && low.kind === 'paint' && detail < 4) {
      up += p.dado;
      field(low, 0, s.L, foot, up, palette.base, 0.86, 0.95);
    }
    const whole = joined && runs.length === 1 && s.rail && s.rail[0] < 0.01 && s.rail[1] > s.L - 0.01;
    runs.forEach(([, k1, skin], i) => {
      const y0 = i === 0 ? up : mass.y[runs[i][0]];
      const y1 = whole ? top : mass.y[k1];
      if (y1 > y0) field(skin, 0, s.L, y0, y1, skin.c, i > 0 || up > foot ? 0.95 : joined ? 0.7 : 0.86, 0.95);
    });
    if (grounded && near && s.seen) {
      slit(pen, s, s.left, -1, p.seed, s.y1 + 0.3 * p.parapet, low.flat);
      slit(pen, s, s.right, 1, p.seed, s.y1 + 0.3 * p.parapet, low.flat);
    }
    if (s.rail && !whole) crown(s, high.m === 'plaster_stained' ? 'plaster' : high.m, high.c, trim, mould, top);
    if (detail < 3) marks(s, runs);

    // Openings.
    for (const o of s.openings) flat(s, o, trim);
    for (const z of s.zones) {
      if (z.k === 0 && notch) back(s, z);
      else recess(s, z, p.skinOf(s, z.k).flat);
    }
    for (const b of s.signs) drawBoardFlat(pen, b, OFF, p.address, signs);
    for (const q of s.lines) if (detail < 3) washing(pen, q, 1);
    for (const u of s.units) if (detail < 4) {
      pen.box('plastic', u.x - 0.4, u.x + 0.4, u.y, u.y + 0.55, 0.09, 0.37, 0xf2f1ea, near ? F | L | R | T : F, 0.95);
      if (near) pen.front('interior_dark', u.x - 0.28, u.x + 0.08, u.y + 0.1, u.y + 0.46, 0.39, WHITE, 0.95);
    }
    for (const b of s.balconies) {
      const wall = p.skinOf(s, b.k).flat;
      // Shade on the wall below, from the sky that the slab keeps away.
      if (detail < 3) pen.front('plaster', b.x0, b.x1, b.y - 0.13 - b.depth * 0.75, b.y - 0.13, OFF * 0.4, shade(wall, 0.8), 0.8, 0.45);
      pen.box('plaster', b.x0, b.x1, b.y - 0.13, solidRail ? b.y + 0.93 : b.y, 0, b.depth, solidRail ? wall : trim, detail < 3 ? F | L | R | D : F | D, 0.92);
      if (solidRail) continue;
      pen.front('metal_painted', b.x0, b.x1, b.y + 0.88, b.y + 0.95, b.depth, palette.grille, 0.95);
      // The bars of a railing cover about a tenth of what is behind them; a few broad ones stand for them.
      if (near) for (let i = 0, n = Math.max(2, Math.round((b.x1 - b.x0) / 0.7)); i <= n; i++) {
        const x = b.x0 + ((b.x1 - b.x0 - 0.05) * i) / n;
        pen.front('metal_painted', x, x + 0.05, b.y, b.y + 0.88, b.depth, palette.grille, 0.95);
      }
    }
    // Sunshades and the dark line below them are what one sees longest of a wall with windows. From here nobody sees their
    // upper or their lower side.
    if (double(s)) for (const q of s.shades) {
      if (q.hood) {
        // A small roof of its own: a slope with a dark underside.
        pen.face(look.shades === 'hood' && p.style === 'sahi_house' ? 'roof_tile' : 'concrete', [q.x0, q.y - 0.16, q.depth, q.x1, q.y - 0.16, q.depth, q.x1, q.y + 0.16, 0, q.x0, q.y + 0.16, 0], p.style === 'sahi_house' ? p.roofColour : trim, 0.95);
        continue;
      }
      pen.front('plaster', q.x0, q.x1, q.y - 0.03, q.y + (q.porch ? 0.1 : 0.06), q.depth, trim, 0.95);
      // Its shade on the wall and the window head; the shadow map does not reach this far.
      pen.front('plaster', q.x0, q.x1, q.y - 0.07 - q.depth * 0.7, q.y - 0.03, OFF * 1.15, SHADE, 0.75, 0.5);
    }
    if (detail < 2) for (const q of s.ribs) {
      const paint = secondColour(p, high.flat, trim);
      if (q.kind === 'panel') continue;
      if (q.kind === 'band' && !near) continue;
      pen.front('plaster', q.x0, q.x1, q.y0, q.y1, q.kind === 'fin' ? Math.max(q.d, OFF + 0.02) : OFF * 0.5, q.kind === 'fin' ? trim : paint, 0.95);
      if (q.kind === 'fin' && near) pen.box('plaster', q.x0, q.x1, q.y0, q.y1, 0, q.d, trim, L | R, 0.8);
    }
    if (detail < 2 && s.seen && (p.band || look.cornice) && facing(s)) {
      const lines = [];
      for (let k = Math.max(1, s.k0); k < s.k1; k++) lines.push(mass.y[k]);
      if (s.rail) lines.push(s.y1);
      for (const y of lines) if (!s.balconies.some((b) => b.y === y)) pen.front('plaster', 0, s.L, y - 0.15, y, 0.07, trim, 0.95);
    }
    // Whoever stands before it while the near level is still on its way is stopped by its gate.
    if (s.flight) drawStairsFlat(pen, s.flight, { inset: s.inset, side: mix(low.flat, 0xb9b2a2, 0.3), gate: gateOf(p) }, detail < 4);
  }
  if (p.main) {
    pen.frame(p.main.f);
    const q = front.steps;
    if (q && near && q.z1 > p.main.inset + 0.05) pen.box('concrete', q.x0, q.x1, q.foot - 0.4, q.foot + (q.rise * q.n) / 2, q.z0, q.z1 - q.tread / 2, WHITE, F | L | R | T, 0.85);
    if (front.kind === 'shops') drawForecourtFar(pen, front, p.main.inset, detail);
  }
  roofOf(pen, plan, p, mass, strips, roof, detail, signs);

  /** What a wall carries, as far as it shows from here: advertisements, bare patches, the frame of brick walls, pipes. */
  function marks(s, runs) {
    const tones = runs.map(([k0, k1, skin]) => ({ y0: mass.y[k0], y1: mass.y[k1], m: skin.m, lo: skin.c, hi: skin.c, aoLo: 0.95, aoHi: 0.95, ...lay }));
    for (const q of s.marks) {
      const size = (q.x1 - q.x0) * (q.y1 - q.y0);
      switch (q.kind) {
        case 'advert':
          drawMark(pen, tones, q, p, new Rng(q.seed), 3, signs, OFF * 0.35);
          break;
        case 'blocked':
          if (near) pen.front(q.m === 'brick' ? 'brick' : 'concrete', q.x0, q.x1, q.y0, q.y1, OFF * 0.35, q.m === 'brick' ? BRICK : 0xf4efe3, 0.8);
          break;
        case 'ragged': {
          if (size < 0.6 || !near) break;
          // Its mean shape: full at the straight edge, narrower at the torn one.
          const [m, tint] = q.m === 'brick' ? ['brick', BRICK] : q.m === 'old' ? ['plaster', palette.wall] : mended(q.m);
          const [a, b, y0, y1, z] = [q.x0, q.x1, q.y0, q.y1, OFF * 0.35];
          const [w, h] = [b - a, y1 - y0];
          if (q.side === 'foot') pen.face(m, [a, y0, z, b, y0, z, b - w * 0.12, y0 + h * 0.55, z, a + w * 0.45, y0 + h * 0.85, z, a + w * 0.1, y0 + h * 0.5, z], tint, 0.85);
          else if (q.side === 'top') pen.face(m, [a, y1, z, a + w * 0.12, y1 - h * 0.55, z, a + w * 0.6, y1 - h * 0.8, z, b - w * 0.1, y1 - h * 0.45, z, b, y1, z], tint, 0.9);
          else pen.front(m, q.side === 'right' ? a + w * 0.35 : a + (q.side === 'pipe' ? w * 0.25 : 0), q.side === 'left' ? b - w * 0.35 : b - (q.side === 'pipe' ? w * 0.25 : 0), y0, y1, z, tint, 0.88);
          break;
        }
        case 'ring': {
          // The window stands in front of it.
          const [m, tint] = mended(q.m);
          pen.front(m, q.x0 + 0.08, q.x1 - 0.08, q.y0 + 0.08, q.y1 - 0.06, OFF * 0.3, tint, 0.95);
          break;
        }
        case 'coat': {
          const w = (q.x1 - q.x0) * 0.72;
          if (w > 0.15) pen.front('plaster', q.side === 'left' ? 0 : s.L - w, q.side === 'left' ? w : s.L, q.y0, q.y1, OFF * 0.35, palette.front, 0.95);
          break;
        }
        case 'column':
        case 'beam':
          if (detail < 2 && (near || q.kind === 'beam')) pen.front('concrete', q.x0, q.x1, q.y0, q.y1, OFF * 0.35, 0xf6f1e6, 0.95);
          break;
        case 'chase':
          if (near && size > 0.4) pen.front('concrete', q.x0, q.x1, q.y0, q.y1, OFF * 0.35, 0xf4efe3, 0.94);
          break;
        case 'pipe': {
          const x = (q.x0 + q.x1) / 2;
          if (near) pen.wire([x, q.y0, 0.04, x, q.y1, 0.04], 0.035, 0xb4b3aa, 0.9);
          break;
        }
        default:
      }
    }
  }

  /** Inside of a verandah or entrance: back wall, sides, floor, ceiling and posts. */
  function hollow(s, notch, foot, c, dado) {
    const inner = mix(c, WHITE, 0.25);
    const y = dado ? foot + 0.85 : foot;
    pen.room = new Porch(pen.f);
    if (dado) pen.front('plaster', notch.x0, notch.x1, foot, y, -notch.depth, palette.base, 0.9, 1);
    pen.front('plaster', notch.x0, notch.x1, y, notch.head, -notch.depth, inner, 1, 0.8);
    pen.right('plaster', notch.x0, -notch.depth, 0, foot, notch.head, inner, 1, 0.9);
    pen.left('plaster', notch.x1, -notch.depth, 0, foot, notch.head, inner, 1, 0.9);
    pen.top('concrete', notch.x0, notch.x1, -notch.depth, s.inset, foot, WHITE);
    pen.down('plaster', notch.x0, notch.x1, -notch.depth, 0, notch.head, inner);
    pen.room = null;
    const timber = look.post === 'timber' && !look.arch;
    const [m, c1] = timber ? ['wood', WHITE] : ['plaster', look.arch ? c : mix(c, WHITE, 0.35)];
    for (const x of front.posts) pen.box(m, x - front.half, x + front.half, foot, notch.head, -2 * front.half - 0.02, -0.02, c1, detail < 3 ? F | L | R : F, 0.85);
    if (look.arch && front.posts.length && detail < 3) for (const [a, b] of front.bays) corners(a, b, notch.head, -0.01, c);
    if (front.closure === 'low') {
      if (detail < 3) for (const [a, b] of front.bays) pen.front('plaster', a, b, foot, foot + 0.5, -0.05, c, 0.85);
      else pen.front('plaster', notch.x0, notch.x1, foot, foot + 0.5, -0.05, c, 0.85);
    }
    // Bars let most of the shade behind them through.
    if (front.closure === 'grille' && detail < 3) for (const [a, b] of front.bays) for (const t of [0.02, 0.33, 0.66, 0.96]) {
      const h = foot + (notch.head - foot) * t;
      pen.front('metal_painted', a, b, h, h + 0.05, -0.05, palette.grille, 0.9);
    }
  }

  /** What an arch leaves of the corners above an opening. */
  function corners(a, b, y, z, c) {
    const h = Math.min(0.55, (b - a) * 0.4);
    const w = (b - a) * 0.3;
    pen.face('plaster', [a, y - h, z, a + w, y, z, a, y, z], c, 0.95);
    pen.face('plaster', [b, y - h, z, b, y, z, b - w, y, z], c, 0.95);
  }

  /** Parapet, by type. */
  function crown(s, m, c, trim, mould, top) {
    const [a, b] = s.rail;
    const y = s.y1;
    const h = p.cap;
    const type = roofEdge(look, s);
    if (detail > 2 && type !== 'slab') {
      // As much wall as an open parapet has solid parts.
      pen.front(m, a, b, y, y + h * ({ rail: 0.4, baluster: 0.65, pierced: 0.7, merlon: 0.7, zigzag: 0.65, crest: 0.7 }[type] ?? 1), 0, c, 0.95, 0.95, mould);
      return;
    }
    switch (type) {
      case 'slab': {
        const d = Math.min(0.35, Math.max(0.05, s.clear * 0.2));
        pen.box('concrete', -s.mLeft * d, s.L + s.mRight * d, y, top, 0, d, WHITE, F | D, 0.95);
        break;
      }
      case 'rail':
        pen.front(m, a, b, y, y + h * 0.23, 0, c, 0.95);
        pen.front('metal_painted', a, b, top - 0.05, top, 0.01, palette.grille, 0.95);
        if (near) pickets('metal_painted', a, b, y + h * 0.23, top - 0.05, Math.min(8, (b - a) / 1.1), 0.05, palette.grille);
        break;
      case 'baluster':
        pen.front(m, a, b, y, y + h * 0.13, 0, c, 0.95);
        pen.front('plaster', a, b, top - 0.11, top, 0.01, trim, 0.95);
        if (near) pickets('plaster', a, b, y + h * 0.13, top - 0.11, Math.min(12, (b - a) / 0.45), 0.42, mix(c, WHITE, 0.4));
        else pen.front(m, a, b, y + h * 0.13, top - 0.11, 0, mix(c, SKY, 0.45), 0.9);
        break;
      case 'pierced':
        pen.front(m, a, b, y, y + h * 0.22, 0, c, 0.95);
        pen.front('plaster', a, b, top - h * 0.2, top, 0.01, trim, 0.95);
        if (near) pickets(m, a, b, y + h * 0.22, top - h * 0.2, Math.min(12, (b - a) / 0.6), 0.36, c);
        else pen.front(m, a, b, y + h * 0.22, top - h * 0.2, 0, mix(c, SKY, 0.5), 0.9);
        break;
      case 'crest': {
        const y1 = y + h * 0.6;
        pen.front(m, a, b, y, y1, 0, c, 0.95, 0.95, mould);
        const w = Math.min((b - a) * 0.62, 5.5) / 2;
        const g = Math.max(0.55, h * 0.95);
        const x = (a + b) / 2;
        pen.face(m, [x - w, y1, 0, x + w, y1, 0, x + w * 0.42, y1 + g * 0.74, 0, x, y1 + g, 0, x - w * 0.42, y1 + g * 0.74, 0], c, 0.95);
        break;
      }
      case 'merlon':
      case 'zigzag': {
        const share = look.parapet === 'merlon' ? 0.42 : 0.35;
        if (!near) {
          pen.front(m, a, b, y, y + h * (share + 0.3), 0, c, 0.95, 0.95, mould);
          break;
        }
        pen.front(m, a, b, y, y + h * share, 0, c, 0.95, 0.95, mould);
        teeth(m, a, b, y + h * share, top, c);
        break;
      }
      default:
        pen.front(m, a, b, y, top, 0, c, 0.95, 0.95, mould);
        if (airy) pen.back(m, a, b, y, top, -0.12, c, 0.8);
    }
  }

  function pickets(m, a, b, y0, y1, count, width, c) {
    const n = Math.max(2, Math.round(count));
    const w = width < 0.1 ? width : ((b - a) / n) * width;
    for (let i = 0; i < n; i++) {
      const x = a + ((b - a) * (i + 0.5)) / n;
      pen.front(m, x - w / 2, x + w / 2, y0, y1, 0, c, 0.95);
    }
  }

  function teeth(m, a, b, y0, y1, c) {
    const blunt = look.parapet === 'merlon';
    const n = Math.min(blunt ? 12 : 24, Math.max(2, Math.round((b - a) / (blunt ? 0.46 : 0.62))));
    const w = (b - a) / n;
    for (let i = 0; i < n; i++) {
      const x = a + (i + 0.5) * w;
      if (blunt) pen.face(m, [x - w * 0.41, y0, 0, x + w * 0.41, y0, 0, x + w * 0.2, y1 - (y1 - y0) * 0.1, 0, x - w * 0.2, y1 - (y1 - y0) * 0.1, 0], c, 0.95);
      else pen.face(m, [x - w / 2, y0, 0, x + w / 2, y0, 0, x, y1, 0], c, 0.95);
    }
  }

  function shop(s, o) {
    const { x0, x1, y0, y1 } = o;
    const { shop: q } = o;
    const shutter = palette.shutters[Math.round(x0 * 7) % 3 === 0 ? 1 : 0];
    if (q.kind === 'shut') pen.front('shutter', x0, x1, y0, y1, OFF, shutter, 0.7);
    else {
      // The curtain is half down, or rolled up below the lintel.
      const half = q.kind === 'half';
      const lid = half ? y0 + q.drop : y1 - 0.24;
      drawGlance(pen, q, x0, x1, y0, lid, OFF, new Rng(p.seed, 'glance', Math.round(x0 * 20)), detail > 1);
      pen.front(half ? 'shutter' : 'metal_painted', x0, x1, lid, y1, OFF, half ? shutter : 0x4c5053, half ? 0.7 : 0.5);
    }
    // The words of the boards are the last thing to go: whoever looks along the street reads them from afar.
    for (const b of q.boards ?? []) drawBoardFlat(pen, b, OFF, p.address, signs);
  }

  function flat(s, o, trim) {
    const { x0, x1, y0, y1 } = o;
    if (o.type === 'shop') {
      shop(s, o);
      return;
    }
    if (o.type === 'vent' && detail > 1) return;
    if (o.type === 'jaali') {
      const wall = p.skinOf(s, o.k).flat;
      pen.front('plaster', x0, x1, y0, y1, OFF, average(mix(wall, trim, 0.4), 0x3a3834, 0.45), 0.9);
      if (near) for (let i = 1; i < 4; i++) pen.front('plaster', x0, x1, y0 + ((y1 - y0) * i) / 4 - 0.05, y0 + ((y1 - y0) * i) / 4 + 0.05, OFF + 0.03, mix(wall, trim, 0.4), 0.95);
      return;
    }
    if (o.type === 'vent') {
      if (framed(s) && detail < 2) pen.front('plaster', x0 - 0.05, x1 + 0.05, y0 - 0.05, y1 + 0.05, OFF * 0.5, mix(p.skinOf(s, o.k).flat, WHITE, 0.4), 0.95);
      pen.front('plaster', x0, x1, y0, y1, OFF, average(GLASS, 0x2a2724, 0.4), 0.85);
      return;
    }
    const door = o.type === 'door';
    if (o.leaves && double(s)) {
      // Leaves folded back on the wall.
      const w = (x1 - x0) / 2;
      for (const side of [-1, 1]) if (o.half !== -side) pen.front('wood_painted', side < 0 ? x0 - w : x1, side < 0 ? x0 : x1 + w, y0, y1, OFF * 0.6, side < 0 ? palette.joinery : shade(palette.joinery, 0.9), 0.92);
    }
    if (framed(s)) surround(pen, p, o, s.L, trim, OFF * 0.5, OFF * 0.8, double(s));
    if (door) {
      const [m, c] = doorSkin(p, o);
      pen.front(m, x0, x1, y0, y1, OFF, c, 0.8);
    }
    else pair(pen, p, o, OFF, 0.88, { two: double(s), arched: o.head && near && facing(s) });
  }

  /** Doors and windows at the back of a room that is open to the street. */
  function inside(s, o, z, ao) {
    if (o.type === 'door') {
      const [m, c] = doorSkin(p, o);
      pen.front(m, o.x0, o.x1, o.y0, o.y1, z, c, ao);
    } else pair(pen, p, o, z, ao + 0.08, { two: double(s) });
  }

  function back(s, z) {
    pen.room = new Porch(pen.f);
    for (const o of z.back) inside(s, o, -z.depth + OFF, 0.9);
    pen.room = null;
  }

  /** Upper galleries: a field in deep shade with its doors and windows, posts and railing in front. */
  function recess(s, z, c) {
    pen.front('plaster', z.x0, z.x1, z.y0, z.y1, OFF * 0.75, shade(c, 0.78), 0.62, 0.42, shade(c, 0.48));
    for (const o of z.back) inside(s, o, OFF * 1.3, 0.5);
    if (z.rail) {
      const y = z.y0 + 0.9;
      if (solidRail) pen.front('plaster', z.x0, z.x1, z.y0, y, OFF + 0.09, shade(c, 0.95), 0.9);
      else {
        pen.front('metal_painted', z.x0, z.x1, y - 0.07, y, OFF + 0.09, palette.grille, 0.9);
        if (detail < 2) for (let i = 0, n = Math.max(2, Math.round((z.x1 - z.x0) / 0.8)); i < n; i++) {
          const x = z.x0 + ((z.x1 - z.x0 - 0.05) * (i + 0.5)) / n;
          pen.front('metal_painted', x, x + 0.05, z.y0, y - 0.07, OFF + 0.09, palette.grille, 0.9);
        }
      }
    }
    for (const x of z.posts) pen.front('plaster', x - z.half, x + z.half, z.y0, z.y1, OFF + 0.12, c, 0.9);
    if (z.type === 'arcade' && detail < 2) for (const [a, b] of z.bays) corners(a, b, z.y1, OFF + 0.12, c);
  }
}

function roofOf(pen, plan, p, mass, strips, roof, detail, signs) {
  const slab = p.look.parapet === 'slab' ? p.cap : 0;
  const paint = (first) => ({ c: p.roofColour, under: WHITE, wall: (i) => p.skinOf(strips[first + i], strips[first + i].k1 - 1) });
  const rings = [plan.body, ...plan.holes];
  if (mass.step?.cover === 'tile') drawLeanTo(pen, plan, p, mass, 1, paint(0));
  else if (mass.step) drawTerrace(pen, [plan.body], mass.y[mass.step.from], p.palette.roof);
  if (roof) {
    drawPitched(pen, roof, detail < 3 ? 1 : 2, paint(roof.base.first));
    if (plan.holes.length) drawTerrace(pen, rings, mass.top - 0.05, p.palette.roof);
  } else drawTerrace(pen, mass.step ? [mass.step.ring] : rings, mass.top + slab, p.palette.roof);
  drawBoxes(pen, plan, p, mass, 1, { stair: p.skinOf.stair, signs });
  if (detail < 3) drawThings(pen, p, mass, 1);
}

// --- LOD 2 -----------------------------------------------------------------------------------------------------------

/** Triangles of one house that has more to show; the average stays below forty. */
const BUDGET = 50;
/** Metres in front of the wall at which windows stand at LOD 2. */
const AHEAD = 0.2;

/**
 * Dark fields of storey k of a wall, from left to right: windows, doors, galleries, shutters.
 * @returns {Array<{x0: number, x1: number, y0: number, y1: number, m: string, c: number, open?: boolean}>} `open`: part of a row that
 *   may be drawn as one field
 */
function fieldsOf(p, s, k) {
  const { palette } = p;
  const out = [];
  for (const o of s.openings) {
    if (o.k !== k || o.type === 'vent' || (o.type === 'shop' && s.main)) continue;
    if (o.type === 'shop') {
      // Shuttered shops round the corner. Those of the main front are drawn with their boards, see street().
      out.push({ x0: o.x0, x1: o.x1, y0: o.y0, y1: o.y1, m: 'plaster', c: shade(palette.shutters[0], 0.88), open: true });
      continue;
    }
    const [m, c] = o.type === 'door' ? doorSkin(p, o) : ['plaster', o.type === 'jaali' ? average(p.trimColour(s), GLASS, 0.6) : meanOf(p, o)];
    out.push({ x0: o.x0, x1: o.x1, y0: o.y0, y1: o.y1, m, c: m === 'glass' ? c : shade(c, o.type === 'door' ? 0.8 : o.type === 'jaali' ? 1 : 0.9) });
  }
  // Rooms that are open to the street, bay by bay between their posts.
  for (const z of s.zones) {
    if (z.k !== k) continue;
    const c = average(p.skinOf(s, k).flat, GLASS, z.k === 0 ? 0.62 : 0.72);
    for (const [x0, x1] of z.bays?.length ? z.bays : [[z.x0, z.x1]]) out.push({ x0, x1, y0: z.y0 + (z.k > 0 ? 0.55 : 0), y1: z.y1, m: 'plaster', c, open: true });
  }
  return out.sort((a, b) => a.x0 - b.x0);
}

/** Wider than this no field may get by joining neighbours: a row of windows must not turn into a band. */
const WIDEST = 3.2;

/**
 * At most `count` fields: those with the least wall between them become one, in the mean colour of what it covers; what
 * would grow too wide so is thinned out instead.
 */
function merged(list, count, wall) {
  let out = list.map((q) => ({ ...q }));
  while (out.length > Math.max(1, count)) {
    let at = 0;
    for (let i = 1; i < out.length; i++) {
      if (out[i].x1 - out[i - 1].x0 > (out[i].open && out[i - 1].open ? 2 : 1) * WIDEST) continue;
      if (at === 0 || out[i].x0 - out[i - 1].x1 < out[at].x0 - out[at - 1].x1) at = i;
    }
    if (at === 0) {
      const n = Math.max(1, count);
      out = Array.from({ length: n }, (_, i) => out[Math.round(((i + 0.5) * out.length) / n - 0.5)]);
      break;
    }
    const [a, b] = [out[at - 1], out[at]];
    const area = (q) => (q.x1 - q.x0) * (q.y1 - q.y0);
    const flat = (q) => (q.m === 'plaster' ? q.c : q.m === 'glass' ? GLASS : shade(q.c, 0.95));
    const q = { x0: a.x0, x1: Math.max(a.x1, b.x1), y0: Math.min(a.y0, b.y0), y1: Math.max(a.y1, b.y1), m: 'plaster', c: 0, open: a.open && b.open };
    const [sa, sb] = [area(a), area(b)];
    q.c = average(wall, average(flat(a), flat(b), sb / (sa + sb)), Math.min(1, (sa + sb) / area(q)));
    out.splice(at - 1, 2, q);
  }
  return out;
}

/** Outline with few corners for a shape that covers a few pixels. */
function coarse(ring, limit) {
  if (ring.length <= limit) return ring;
  const quick = thin(ring, limit, false);
  return signedArea(quick) > 0 && !crossesItself(quick) ? quick : thin(ring, limit, true);
}

/** Take away the corner that matters least until `limit` are left; `careful`: only corners whose removal keeps the ring simple. */
function thin(ring, limit, careful) {
  const pts = ring.slice();
  while (pts.length > limit) {
    const order = pts.map((b, i) => {
      const a = pts[(i + pts.length - 1) % pts.length];
      const c = pts[(i + 1) % pts.length];
      return [Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])), i];
    }).sort((p, q) => p[0] - q[0]);
    const next = careful ? order.find(([, i]) => !crossesItself(pts.filter((_, k) => k !== i))) : order[0];
    if (!next) break;
    pts.splice(next[1], 1);
  }
  return pts;
}

const edgeFrame = (a, b) => {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return { len, f: { ox: b[0], oz: b[1], ux: (a[0] - b[0]) / len, uz: (a[1] - b[1]) / len, nx: (b[1] - a[1]) / len, nz: -(b[0] - a[0]) / len } };
};

function lid(pen, m, ring, y, c) {
  if (ring.length === 4 || ring.length === 3) {
    // Nearly every outline: a fan is right for convex quadrilaterals.
    const n = ring.length;
    let convex = true;
    for (let i = 0; i < n && convex; i++) {
      const [p, q, r] = [ring[i], ring[(i + 1) % n], ring[(i + 2) % n]];
      convex = (q[0] - p[0]) * (r[1] - q[1]) - (q[1] - p[1]) * (r[0] - q[0]) >= 0;
    }
    if (convex) {
      pen.worldCap(m, ring, n === 4 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2], y, c);
      return;
    }
  }
  const { points, indices } = triangulate([ring]);
  pen.worldCap(m, points, indices, y, c);
}

/** How far in front of a wall the simplified outline runs, at most. */
function bulge(s, ring) {
  let most = 0;
  for (let i = 0; i < ring.length; i++) {
    const at = (v) => [(v[0] - s.f.ox) * s.f.ux + (v[1] - s.f.oz) * s.f.uz, (v[0] - s.f.ox) * s.f.nx + (v[1] - s.f.oz) * s.f.nz];
    const [[bx, bz], [ax, az]] = [at(ring[i]), at(ring[(i + 1) % ring.length])];
    // Only sides that look the same way as the wall can hide it.
    if (bx - ax < 0.5 * Math.hypot(bx - ax, bz - az) || bx <= 0 || ax >= s.L) continue;
    const z = (x) => az + ((x - ax) / (bx - ax || 1)) * (bz - az);
    most = Math.max(most, z(Math.max(0, ax)), z(Math.min(s.L, bx)));
  }
  return most;
}

/**
 * @param {0 | 1 | 2} [plain] what to leave out when a building does not fit the budget: 1 everything on walls and roof and the
 *   shape of the low roof over a verandah, 2 pitched roofs too
 */
export function drawFar(pen, plan, p, mass, roof, plain = 0, signs = undefined) {
  const { step } = mass;
  const limit = plain ? 7 : roof || step ? 6 : 8;
  const ring = coarse(plan.body, limit);
  const upper = step ? coarse(step.ring, 5) : null;
  const exact = ring === plan.body;
  const wallOf = exact ? (i) => i : (i) => nearestWall(plan, ring[i], ring[(i + 1) % ring.length]);
  const strips = layoutOf(plan, p, mass, false);

  // A pitched roof lies on the exact outline, so it needs walls that were not simplified; otherwise a flat one of half its height.
  const pitched = roof !== null && plain < 2 && (step ? upper === step.ring : exact);
  // What see-through parapets let through is taken off their height.
  const parapet = p.cap * (p.look.parapet === 'rail' || p.look.parapet === 'pierced' || p.look.parapet === 'baluster' ? 0.55 : 0.85);
  const crown = roof && !pitched ? mass.top + (roof.crown - mass.top) * 0.5 : mass.top + parapet;
  const lower = step ? mass.y[step.from] + (step.cover === 'terrace' ? parapet : 0) : crown;
  const lay = layAll(p, mass);

  /** One wall between y0 and y1, in up to two skins. */
  const wall = (a, b, s, y0, y1, ao, room) => {
    const { len, f } = edgeFrame(a, b);
    if (len < 0.02) return;
    pen.frame(f);
    let runs = runsOf(p, s);
    if (runs.length > 1 && room < 2) runs = [runs[0]];
    runs.slice(0, 2).forEach(([k0, , skin], i, all) => {
      if (skin.m === 'plaster_stained') pen.lay(lay);
      pen.front(skin.m, 0, len, i === 0 ? y0 : mass.y[k0], i + 1 < all.length ? mass.y[all[i + 1][0]] : y1, 0, skin.c, i === 0 ? ao : 0.95, 0.95);
      pen.lay(null);
    });
  };
  // Sides in two finishes show it as long as there is room for the street front.
  let extra = plain ? 0 : 4;
  ring.forEach((a, i) => {
    const s = strips[wallOf(i)];
    const two = runsOf(p, s).length > 1 && s.L > 4 && extra >= 2;
    if (two) extra -= 2;
    wall(a, ring[(i + 1) % ring.length], s, mass.base, lower, 0.75, two ? 2 : 0);
  });
  if (step) {
    const first = plan.walls.length;
    const cut = strips.slice(first).find((s) => s.i < 0) ?? strips[first];
    upper.forEach((a, i) => wall(a, upper[(i + 1) % upper.length], cut, lower - 0.05, crown, 0.9, 0));
    if (step.cover === 'tile' && !plain) drawLeanTo(pen, plan, p, mass, 2, { c: p.roofColour, under: WHITE, wall: (i) => p.skinOf(strips[i], 0) });
    else lid(pen, step.cover === 'tile' ? 'roof_tile' : 'roof_terrace', ring, lower, step.cover === 'tile' ? p.roofColour : p.palette.roof);
  }
  if (pitched) drawPitched(pen, roof, 2, { c: p.roofColour, under: WHITE, wall: (i) => p.skinOf(strips[roof.base.first + i], strips[roof.base.first + i].k1 - 1) });
  else lid(pen, roof ? roof.m : 'roof_terrace', upper ?? ring, crown, roof ? p.roofColour : p.palette.roof);
  if (plain) return;

  // The rest of the budget: first the street front, then what breaks the sky line, then the other sides.
  const boxes = roof ? 0 : mass.boxes.reduce((n, b) => (n === 0 ? FAR_COST[b.kind] : n), 0);
  const spare = () => Math.floor((BUDGET - pen.triangles) / 2);
  const mains = strips.filter((s) => s.main);
  const keep = Math.min(boxes / 2, Math.max(0, spare() - 5));
  street(mains, spare() - keep);
  if (!roof) drawBoxes(pen, plan, p, mass, 2, { stair: p.skinOf.stair, room: BUDGET - pen.triangles, signs });
  if (p.style !== 'shed') {
    for (const s of strips.filter((q) => !q.main && (q.seen || q.partly) && q.L > 4.5).sort((a, b) => b.L - a.L)) {
      if (spare() < 1) break;
      windows([s], spare(), s.L > 9 ? 3 : 2);
      // Shops round the corner have their boards, too.
      const boards = boardsOf(s.openings.map((o) => o.shop));
      const z = boards.length > 0 && spare() >= boards.length ? lift(s) : null;
      if (z === null) continue;
      pen.frame(s.f);
      const bands = spare() >= 2 * boards.length;
      for (const b of boards) fascia(b, z, bands);
    }
  }

  /** The long boards over shops. */
  function boardsOf(shops) {
    return shops.flatMap((q) => (q?.boards ?? []).filter((b) => b.kind === 'fascia'));
  }

  /** A board in the mean of its colours and, if `banded`, the band with the address below it in its own. @returns {number} quads */
  function fascia(b, z, banded) {
    const foot = banded ? b.foot : null;
    const y = b.y0 + (foot?.h ?? 0);
    pen.front('metal_painted', b.x0, b.x1, y, b.y1, z + 0.03, toneOfBoard(signs, b, p.address), 0.95);
    if (foot) pen.front('metal_painted', b.x0, b.x1, b.y0, y, z + 0.03, footTone(signs, b, p.address), 0.95);
    return foot ? 2 : 1;
  }

  /** Windows of these walls in `room` quads, not more than `most` to a storey. */
  function windows(list, room, most) {
    const rows = [];
    for (const s of list) for (let k = s.k0; k < s.k1; k++) {
      const fields = fieldsOf(p, s, k);
      if (fields.length) rows.push({ s, k, fields });
    }
    if (rows.length === 0 || room < 1) return;
    let n = most;
    const need = (q) => rows.reduce((sum, r) => sum + Math.min(q, r.fields.length), 0);
    while (n > 1 && need(n) > room) n--;
    for (const { s, k, fields } of rows.slice(0, room)) {
      const z = lift(s);
      if (z === null) continue;
      pen.frame(s.f);
      for (const q of merged(fields, n, p.skinOf(s, k).flat)) pen.front(q.m, q.x0, q.x1, q.y0, q.y1, z, q.c, 0.88);
    }
  }

  /** Depth at which something stands clear of the simplified wall; null where the outline has lost too much. */
  function lift(s) {
    const z = AHEAD + (s.k0 > 0 && step ? (upper === step.ring ? 0 : bulge(s, upper)) : exact ? 0 : bulge(s, ring));
    return z > 2.2 ? null : z;
  }

  /** The front: shops with their boards and awnings, balconies with their shade, rows of windows. */
  function street(list, room) {
    let left = room;
    const { front } = mass;
    const quad = (m, x0, x1, y0, y1, z, c, lo, hi) => {
      if (left < 1) return;
      left--;
      pen.front(m, x0, x1, y0, y1, z, c, lo, hi);
    };
    for (const s of list) {
      const z = lift(s);
      if (z === null) continue;
      pen.frame(s.f);
      if (s.k0 === 0 && front.kind === 'shops') {
        const open = front.shops.filter((q) => q.kind !== 'stair');
        const [x0, x1] = [open[0].x0, open[open.length - 1].x1];
        // Shut ones show their curtain, the others wooden counters and shade.
        const shut = open.filter((q) => q.kind === 'shut').length / open.length;
        quad('plaster', x0, x1, mass.y[0], front.notch.head, z, average(average(0x2a2622, 0x6a5844, 0.3), p.palette.shutters[0], shut), 0.8, 0.7);
        const boards = boardsOf(open);
        const ink = (b) => toneOfBoard(signs, b, p.address);
        if (boards.length > 0) {
          const y0 = Math.min(...boards.map((b) => b.y0));
          const y1 = Math.max(...boards.map((b) => b.y1));
          const bands = left > 5 + 2 * boards.length;
          if (boards.length <= 3 && left > 5 + boards.length) for (const b of boards) left -= fascia(b, z, bands);
          else quad('metal_painted', boards[0].x0, boards[boards.length - 1].x1, y0, y1, z + 0.03, boards.slice(1).reduce((c, b, i) => average(c, ink(b), 1 / (i + 2)), ink(boards[0])), 0.95);
        }
        const awnings = open.filter((q) => q.awning).map((q) => q.awning);
        if (awnings.length && left > 6) {
          const a = awnings[p.seed % awnings.length];
          left--;
          pen.face(a.kind === 'sheet' ? 'metal_sheet' : 'plaster', [a.x0, a.y - a.fall, a.depth + z, a.x1, a.y - a.fall, a.depth + z, a.x1, a.y, z, a.x0, a.y, z], a.kind === 'sheet' ? a.c : mix(a.c, 0xd2cbbb, 0.25), 0.95);
        }
      }
      for (const b of s.signs) quad('metal_painted', b.x0, b.x1, b.y0, b.y1, z + b.z + b.d, toneOfBoard(signs, b, p.address), 0.95);
      for (const b of s.balconies) {
        if (left < 6) break;
        // Slab and railing as one light line, with the shade below it.
        const solid = p.look.rail === 'wall' || p.look.rail === 'baluster';
        quad('plaster', b.x0, b.x1, b.y - 0.13, b.y + (solid ? 0.9 : 0.05), z + b.depth, solid ? p.skinOf(s, b.k).flat : p.trimColour(s), 0.95);
        quad('plaster', b.x0, b.x1, b.y - 0.6, b.y - 0.13, z - 0.05, shade(p.skinOf(s, b.k).flat, 0.62), 0.7);
      }
    }
    windows(list, left, 6);
    left = spare() - keep;
    // One shade over a whole row is a line that shows from far away.
    for (const s of list) {
      const z = lift(s);
      if (z === null) continue;
      pen.frame(s.f);
      for (const q of s.shades) if (q.x1 - q.x0 > 2.4 && left > 0) quad('plaster', q.x0, q.x1, q.y - 0.05, q.y + 0.08, z + q.depth * 0.8, p.trimColour(s), 0.95);
    }
  }
}

function nearestWall(plan, a, b) {
  let best = 0;
  let score = Infinity;
  const x = (a[0] + b[0]) / 2;
  const z = (a[1] + b[1]) / 2;
  plan.walls.forEach((w, i) => {
    const mx = w.f.ox + (w.f.ux * w.L) / 2;
    const mz = w.f.oz + (w.f.uz * w.L) / 2;
    const d = Math.hypot(mx - x, mz - z);
    if (d < score) [best, score] = [i, d];
  });
  return best;
}
