// Windows and doors as flat shapes in front of a wall: a frame with its sill, and two halves in different tones, the way a
// window looks from across a square. LOD 1 draws all openings so, LOD 0 those high up on the largest buildings.

import { flatFill, toneOf } from './odd.js';
import { average, shade } from './pen.js';

const WHITE = 0xffffff;
/** Glass in a window as a tint of plaster: in shade, and where it mirrors some sky. */
export const GLASS = 0x3f4c55;
const MIRROR = 0x66757d;
const DARK = ['interior_dark', WHITE];

/** What a window is made as; bands of glass have metal sashes whatever the other windows have. */
const kindOf = (p, o) => (o.type === 'ribbon' ? 'sliding' : o.window ?? p.look.window);

/**
 * Left and right half of a window as material and tint: a painted leaf, glass behind a grille, a curtain, the dark of the
 * room. The two are never the same tone.
 * @returns {[[string, number], [string, number]]}
 */
function halves(p, o) {
  const { palette } = p;
  const kind = kindOf(p, o);
  const at = o.side > 0 ? 1 : 0;
  const cloth = (t) => ['plaster', average(o.curtain, GLASS, t)];
  if (kind === 'bars' || kind === 'leaves') {
    const out = [['wood_painted', palette.joinery], ['wood_painted', shade(palette.joinery, 0.82)]];
    if (o.open) for (const i of [0, 1]) if (!o.half || (o.half > 0) === (i === 1)) out[i] = DARK;
    if (o.open && !o.half) out[at] = o.curtain ? cloth(0.4) : ['glass', WHITE];
    return out;
  }
  const bars = (c) => (kind === 'grille' ? average(c, palette.grille, 0.16) : c);
  const out = [];
  out[at] = o.open ? DARK : ['plaster', bars(GLASS)];
  out[1 - at] = o.curtain ? cloth(0.5) : ['plaster', bars(MIRROR)];
  return out;
}

/**
 * Material and tint of a door as one flat field. Those of shops and staircases are always painted; one that stands open shows
 * its curtain, or the dark behind a gate. @returns {[string, number]}
 */
export function doorSkin(p, o) {
  if (o.glazed) return ['glass', WHITE];
  if (o.open === 'stairs') return ['plaster', average(0x2a2724, p.palette.grille, 0.2)];
  if (o.open) return ['plaster', average(o.curtain, 0x2a2724, 0.22)];
  return p.varnish && !o.stair && o.k === 0 ? ['wood', WHITE] : ['wood_painted', p.palette.door];
}

/** The whole window as one tint of plaster. */
export function meanOf(p, o) {
  if (o.fill) return toneOf(o);
  const flat = ([m, c]) => (m === 'interior_dark' ? 0x2a2724 : m === 'glass' ? GLASS : c);
  const [a, b] = halves(p, o);
  return average(flat(a), flat(b), 0.5);
}

/** Colour of the frame a window has. */
export const frameOf = (p, o) => (kindOf(p, o) === 'sliding' ? 0xc9ccce : p.palette.joinery);

/** Is there a border in the second colour around it? */
const bordered = (p, o) =>
  p.look.cornice || p.scheme === 'scheme' || p.style === 'matha' || p.style === 'lodge' || (!o.quiet && p.look.shades === 'border') || (p.style === 'sahi_house' && p.seed % 5 < 3);

/** The halves of a window at depth z. What is behind them shows between them as a bar. `arched`: without the upper corners. */
export function pair(pen, p, o, z, ao, { two = true, arched = false } = {}) {
  const { x0, x1, y0, y1 } = o;
  if (o.fill) {
    flatFill(pen, o, z, ao);
    return;
  }
  if (!two) {
    pen.front('plaster', x0, x1, y0, y1, z, meanOf(p, o), ao);
    return;
  }
  const t = 0.035;
  const tones = halves(p, o);
  // Bands of glass have more than two sashes.
  const n = o.type === 'ribbon' ? Math.max(2, Math.round((x1 - x0) / 0.95)) : 2;
  const [w, h] = [(x1 - x0) * 0.3, Math.min((x1 - x0) * 0.42, (y1 - y0) * 0.3)];
  for (let i = 0; i < n; i++) {
    const [m, c] = tones[i % 2];
    const [a, b] = [x0 + ((x1 - x0) * i) / n + t, x0 + ((x1 - x0) * (i + 1)) / n - t];
    if (!arched) pen.front(m, a, b, y0 + t, y1 - t, z, c, ao);
    else if (i === 0) pen.face(m, [a, y0 + t, z, b, y0 + t, z, b, y1 - t, z, a + w, y1 - t, z, a, y1 - h, z], c, ao);
    else pen.face(m, [a, y0 + t, z, b, y0 + t, z, b, y1 - h, z, b - w, y1 - t, z, a, y1 - t, z], c, ao);
  }
}

/** Frame around an opening of a wall that is L long, broader below, where the sill is. Depths of frame and sill. */
export function surround(pen, p, o, L, trim, z0, z1, sill = true) {
  if (o.fill === 'hole') return;
  const { x0, x1, y0, y1 } = o;
  const door = o.type === 'door';
  const wide = door || bordered(p, o);
  const w = wide ? 0.1 : 0.03;
  pen.front('plaster', Math.max(0, x0 - w), Math.min(L, x1 + w), door ? y0 : y0 - w - (wide ? 0.05 : 0), y1 + w, z0, wide ? trim : frameOf(p, o), 0.95);
  if (!wide && !o.flush && sill) pen.front('concrete', Math.max(0, x0 - 0.07), Math.min(L, x1 + 0.07), y0 - 0.1, y0 - 0.03, z1, WHITE, 0.95);
}
