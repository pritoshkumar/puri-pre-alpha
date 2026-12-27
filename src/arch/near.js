// LOD 0: the building as someone on the pavement sees it.

import { Rng } from '../shared/rng.js';
import { B, D, F, L, R, T, mix, shade, shifted } from './pen.js';
import { Porch } from './light.js';
import { HEADROOM } from './massing.js';
import { drawDoor, drawVent, drawWindow, frame, grille, jaali } from './joinery.js';
import {
  airUnit, archFill, archRise, balcony, boxFrame, brackets, cornice, course, hood, medallion, mouldOf, parapet, pilaster, pipe,
  plant, porch, post, railing, slit, sunshade, washing, weed,
} from './elements.js';
import { doorSkin, pair, surround as flatSurround } from './flat.js';
import { drawBoxes, drawLeanTo, drawPitched, drawTerrace, drawThings } from './roof.js';
import { drawBoard, label } from './boards.js';
import { drawForecourt, drawShop } from './shopfront.js';
import { drawStairs, gateOf } from './stairs.js';
import { drawWall } from './wall.js';
import { isFree, takenOn } from './dress.js';
import { bundle, drawMark, drips, meterBoard, streak } from './weather.js';

const WHITE = 0xffffff;
const MUD = 0x8f7a5c;
/** What a house may have at LOD 0: LIMIT[0] of index.js, which imports this file. */
const ENOUGH = 5000;
const PIPES = [0xe9e7df, 0xc8cac8, 0x9b9f9f, 0xb9653f, 0x8a8f8c];
/**
 * How the texture of aged plaster lies on storey k: its damp foot on the floor, its sooty head below the next slab. It is made
 * three metres high and stretches to what the storey has. Every storey shows another part of it.
 */
export const layOf = (mass, k) => ({ v0: mass.y[k], vs: Math.max(0.72, Math.min(1.25, 3 / (mass.y[k + 1] - mass.y[k]))), du: k * 1.37 });
/** Height of the solid wall below what crowns a parapet, as a share of the parapet. */
const SOLID = { plain: 1, bare: 1, slab: 1, merlon: 0.42, zigzag: 0.35, crest: 0.6, pierced: 0.14 / 0.85, rail: 0.22 / 0.95, baluster: 0.12 / 0.9 };

/** Ornament and railings on a roof face the street; the other sides are walled up. */
export const roofEdge = (look, s) =>
  look.parapet === 'plain' || look.parapet === 'bare' || look.parapet === 'slab' || s.main || s.kind === 'front' ? look.parapet : 'plain';

const apart = (a, b) => Math.abs(((a >> 16) & 255) - ((b >> 16) & 255)) + Math.abs(((a >> 8) & 255) - ((b >> 8) & 255)) + Math.abs((a & 255) - (b & 255));
/** Colour of columns, fins and panels on a wall: the accent, unless it hardly differs from the wall. */
export const secondColour = (p, c, trim) => (apart(p.palette.accent, c) > 60 ? p.palette.accent : apart(trim, c) > 60 ? trim : shade(c, 0.78));

/**
 * @param {import('./pen.js').Pen} pen
 * @param {import('./layout.js').Strip[]} strips
 * @param {{labels: any[]}} out
 * @param {number} level 0 normally; 1 to 8 for buildings whose size would break the triangle budget. The street front at
 *   eye level keeps its detail longest.
 */
export function drawNear(pen, plan, p, mass, strips, roof, out, level, ctx) {
  const written = out.labels.length;
  drawHouse(pen, plan, p, mass, strips, roof, out, level, ctx);
  if (mass.front?.kind !== 'shops' || pen.triangles <= ENOUGH) return;
  // Rather a plain shop than a house with less detail all over: the same once more without the surround of its shops.
  pen.reset(pen.uBase, pen.vBase);
  out.labels.length = written;
  pen.trim = false;
  drawHouse(pen, plan, p, mass, strips, roof, out, level, ctx);
  pen.trim = true;
}

function drawHouse(pen, plan, p, mass, strips, roof, out, level, ctx) {
  const rng = new Rng(p.seed, 'near');
  const { look, palette } = p;
  const { front } = mass;
  /** Wear of the wall at hand: new paint on the front leaves the sides as old as they are. */
  let condition = p.condition;
  const joinery = {
    window: look.window, pattern: p.pattern, wood: palette.joinery, door: palette.door, grille: palette.grille,
    alu: p.seed % 4 === 0 ? 0x5a4636 : 0xc9ccce, varnish: p.varnish, planks: look.planks, p,
  };
  const old = p.style === 'matha' || p.style === 'lodge';
  const sahi = p.style === 'sahi_house';
  const shed = p.style === 'shed';
  const facing = (s) => s.main || s.kind === 'front';
  /** Detail of storey k of a wall, from 0 within arm's reach to 5 for dark fields and a few posts. */
  const tier = (s, k) => Math.max(0, Math.min(5, level - (k === 0 && facing(s) ? 1 : 0) + (k >= (level > 0 ? 2 : 1) ? 1 : 0) + (facing(s) ? 0 : 2)));
  /** On the largest buildings windows away from the street are only painted on. */
  const flatOnly = (s, o) => level >= 4 && ['window', 'vent', 'ribbon', 'jaali'].includes(o.type) && (!facing(s) || (level >= 5 && o.k >= 2) || (level >= 7 && (o.k >= 1 || (level >= 8 && !s.main))));
  /** Carved frames around the doors of the older houses. */
  const portal = old ? (p.seed % 5 < 3 ? 'stone_carved' : 'wood') : sahi && p.seed % 9 < 4 ? 'wood' : null;

  for (const s of strips) {
    pen.frame(s.f);
    condition = p.wear(s);
    if (s.seen || s.partly) drawSeen(s);
    else drawBlind(s);
    if (s.flight) drawStairs(pen, s.flight, { inset: s.inset, base: mass.low[s.i] - 0.3, side: mix(p.skinOf(s, 0).flat, 0xb9b2a2, 0.3), door: palette.door, gate: gateOf(p) }, level + (facing(s) ? 0 : 1));
  }
  condition = p.condition;
  if (p.main) {
    steps();
    if (front.kind === 'shops') {
      pen.frame(p.main.f);
      drawForecourt(pen, front, p.main.inset, p.seed, Math.max(0, level - 1), ctx.signs, ctx.pilot);
    }
  }
  roofs();

  /** A mark on a wall, and the label of what is written there. */
  function mark(bands, q, detail) {
    const said = drawMark(pen, bands, q, p, new Rng(q.seed), detail, ctx.signs);
    if (said) label(pen, out, { trade: q.trade, say: q.say, x0: q.x0, x1: q.x1, y0: q.y0, y1: q.y1, z: 0.01, d: 0 }, said, 'modelled', p.address);
  }

  /** Walls nobody looks at from close by: against a neighbour or in a slot. */
  function drawBlind(s) {
    const bands = [];
    for (let k = s.k0; k < s.k1; k++) {
      const { m, c } = p.skinOf(s, k);
      bands.push({ y0: k === s.k0 ? s.y0 : mass.y[k], y1: mass.y[k + 1], m, lo: k === 0 ? shade(c, 0.86) : c, hi: c, aoLo: k === 0 ? 0.55 : 0.85, aoHi: 0.95, ...(m === 'plaster_stained' ? layOf(mass, k) : {}) });
    }
    const { smooth, c, flat } = p.skinOf(s, s.k1 - 1);
    if (s.rail) bands.push({ y0: s.y1, y1: s.y1 + p.cap, m: smooth, lo: c, hi: mouldOf(c, condition), aoLo: 0.95, x0: s.rail[0], x1: s.rail[1] });
    drawWall(pen, 0, s.L, bands, []);
    // Lower down the neighbour hides everything.
    if (level < 5) for (const q of s.marks) if (q.y1 > mass.y[0] + 2.6) mark(bands, q, 3);
    if (s.rail) parapet(pen, s, 'plain', s.rail[0], s.rail[1], s.y1, p.cap, tones(flat), 1, openEnds(s));
  }

  /** Ends of a solid parapet that meet a railing or a pierced one round the corner. */
  function openEnds(s) {
    const open = (q) => q.seen && q.rail && SOLID[roofEdge(look, q)] < 1;
    return (open(s.left) ? L : 0) | (open(s.right) ? R : 0);
  }

  function tones(c, trim = palette.trim) {
    return { wall: c, trim, mould: mouldOf(c, condition), rail: palette.grille, balusters: trim === palette.trim && p.scheme === 'scheme' ? trim : mix(c, WHITE, 0.4), pipes: look.rail === 'pipes' };
  }

  /** Horizontal stripes of a wall: splash zone, dado, storeys, parapet. */
  function bandsOf(s, clad, y0, solid) {
    const bands = [];
    const add = (a, b, m, k, lo, hi, aoLo, aoHi, more) => {
      if (b - a > 0.02) bands.push({ y0: a, y1: b, m, lo, hi, aoLo, aoHi, ...(m === 'plaster_stained' ? layOf(mass, k) : {}), ...more });
    };
    const mass0 = mass.y[0];
    for (let k = s.k0; k < s.k1; k++) {
      const { m, c, kind } = p.skinOf(s, k);
      if (k > 0) {
        add(mass.y[k], mass.y[k + 1], m, k, shade(c, 0.95), c, 0.93, 0.95);
        continue;
      }
      const y1 = mass.y[1];
      const dirty = mix(c, MUD, 0.1 + condition * 0.22);
      add(y0, mass0, m, 0, mix(c, MUD, 0.5), dirty, 0.5, 0.8);
      if (clad) {
        add(mass0, y1, clad.m, 0, mix(clad.c, MUD, 0.12), clad.c, 0.8, 0.95);
        continue;
      }
      const painted = p.dado > 0 && kind === 'paint';
      if (!painted && (m === 'plaster_stained' || !facing(s))) {
        // The texture brings its own damp foot, and away from the street a plain gradient will do.
        add(mass0, y1, m, 0, mix(c, MUD, m === 'plaster_stained' ? 0.05 : 0.1), c, 0.84, 0.95);
        continue;
      }
      const dado = mass0 + Math.min(p.dado || 0.8, (y1 - mass0) * 0.4);
      if (painted) add(mass0, dado, m, 0, mix(palette.base, MUD, 0.2), palette.base, 0.8, 0.95);
      else add(mass0, dado, m, 0, dirty, c, 0.8, 0.97);
      add(dado, y1, m, 0, c, shade(c, 0.97), 0.97, 0.94);
    }
    if (solid > 0) {
      const { smooth, m, c } = p.skinOf(s, s.k1 - 1);
      add(s.y1, s.y1 + solid, m === 'plaster_stained' ? smooth : m, 0, c, mouldOf(c, condition), 0.95, 0.95, { x0: s.rail[0], x1: s.rail[1] });
    }
    return bands;
  }

  function drawSeen(s) {
    /** Per storey: skin, and how frames and reveals are finished. */
    const storeys = Array.from({ length: s.k1 }, (_, k) => {
      if (k < s.k0) return null;
      const skin = p.skinOf(s, k);
      return { ...skin, joinery: { ...joinery, wall: skin.edge, plaster: skin.smooth, trim: p.trimColour(s) } };
    });
    // What belongs to no storey goes by the lowest one here, whatever is on top by the highest.
    const { m, flat: c } = storeys[s.k0];
    const trim = p.trimColour(s);
    /** The common coat of Bada Danda picks out everything that stands proud of the wall in white. */
    const white = p.inCoat(s);
    const local = rng.fork(`${s.i}/${s.k0}`);
    const grounded = s.k0 === 0;
    const street = s.main && grounded;
    const clad = p.clad !== null && street && front.kind !== 'verandah' ? { m: 'tile_wall', c: p.clad, kind: 'tiles' } : null;

    // --- wall with everything that is cut out of it
    const cut = s.openings.filter((o) => !flatOnly(s, o));
    const holes = cut.map((o) => ({ x0: o.x0, x1: o.x1, y0: o.y0, y1: o.y1, dim: o.dim }));
    for (const z of s.zones) holes.push({ x0: z.x0, x1: z.x1, y0: z.y0, y1: z.y1 });
    let type = s.rail ? roofEdge(look, s) : null;
    let h = p.cap;
    if (level >= 7 && type && SOLID[type] < 1) {
      // As much wall as the balustrade has solid parts.
      type = 'plain';
      h *= 0.65;
    }
    const solid = type ? SOLID[type] * h : 0;
    const y0 = grounded && s.inset > 0 ? mass.y[0] : s.y0;
    const bands = bandsOf(s, clad, y0, solid);
    drawWall(pen, 0, s.L, bands, holes);
    if (grounded && s.inset > 0) plinth(s, street);
    if (grounded && s.seen) {
      slit(pen, s, s.left, -1, p.seed, s.y1 + solid * 0.6, c);
      slit(pen, s, s.right, 1, p.seed, s.y1 + solid * 0.6, c);
    }

    // --- openings
    s.openings.forEach((o, i) => {
      const detail = tier(s, o.k);
      const { joinery: paint, flat: around, kind } = storeys[o.k];
      const { plaster } = paint;
      if (flatOnly(s, o)) {
        flatSurround(pen, p, o, s.L, trim, 0.006, 0.009);
        pair(pen, p, o, 0.013, 0.85);
        return;
      }
      switch (o.type) {
        case 'window':
          window(s, o, paint, around, kind === 'cement' || kind === 'brick' ? 0xd6d2c6 : trim, detail);
          break;
        case 'vent':
          drawVent(pen, o, paint, detail);
          break;
        case 'jaali':
          jaali(pen, o, plaster, plaster === 'concrete' ? WHITE : white ? trim : mix(around, trim, 0.4), detail);
          if (detail < 2) border(o, trim, 0.07, 0.012);
          break;
        case 'ribbon':
          drawWindow(pen, o, { ...paint, window: 'sliding' }, detail);
          if (detail < 3) for (const x of [o.x0 - 0.1, o.x1 + 0.1]) if (x > 0.05 && x < s.L - 0.05) pen.box('plaster', x - 0.05, x + 0.05, o.y0 - 0.2, o.y1 + 0.12, 0, 0.3, trim, F | L | R | T | D, 0.92);
          break;
        case 'shop':
          drawShop(pen, o, { wall: clad?.c ?? paint.wall, plaster: clad?.m ?? plaster, shutters: palette.shutters, inset: s.inset, src: 'modelled', wear: condition, address: p.address }, rng.fork(`shop${s.i}/${i}`), detail, out, ctx.signs);
          break;
        default:
          drawDoor(pen, { ...o, sill: true }, paint, detail, o.glazed ? 'glass' : o.k > 0 ? 'panel' : o.stair ? 'flush' : look.door === 'glass' ? 'panel' : look.door);
          if (o.balcony && !o.glazed && detail < 2 && local.chance(0.4)) pen.face('fabric', [o.x0 + 0.1, o.y0 + 0.1, -0.05, o.x1 - 0.1, o.y0 + 0.12, -0.05, o.x1 - 0.1, o.y1 - 0.12, -0.08, o.x0 + 0.1, o.y1 - 0.12, -0.08], o.curtain, 0.75);
          if (detail < 2 && !o.stair) doorway(s, o, trim, detail);
      }
    });
    for (const z of s.zones) zone(s, z, storeys[z.k].flat, trim, storeys[z.k].joinery, local);

    // --- what hangs on it
    for (const q of s.ribs) rib(s, q, c, trim);
    for (const b of s.balconies) {
      const detail = tier(s, b.k);
      const cage = look.cage && !p.grand && b.k + 1 < mass.y.length ? mass.y[b.k + 1] - 0.14 : undefined;
      balcony(pen, b, look.rail, { wall: white && look.rail === 'baluster' ? trim : storeys[b.k].flat, trim, rail: palette.grille }, detail, cage);
      if (old && detail < 2) brackets(pen, b.x0, b.x1, b.y - 0.13, b.depth, storeys[b.k].flat, detail);
      if (detail < 2) onBalcony(b, local);
    }
    for (const q of s.lines) washing(pen, q, 0);
    const slabColour = condition > 0.55 ? mix(trim, 0x9a958a, 0.4) : trim;
    for (const q of s.shades) {
      if (level >= 4 && !facing(s)) continue;
      const detail = tier(s, q.k);
      if (q.porch) porch(pen, q, WHITE, trim);
      else if (q.hood) hood(pen, q, sahi ? 'roof_tile' : p.seed % 3 === 0 ? 'metal_sheet' : 'concrete', sahi ? p.roofColour : p.seed % 3 === 0 ? 0xb9705c : slabColour, slabColour, detail);
      else sunshade(pen, q, slabColour);
    }
    if (level < 4 && facing(s) && condition > 0.28) weeds(s, local);
    if (s.seen) mouldings(s, c, trim);
    if (s.rail) crown(s, storeys[s.k1 - 1].flat, trim, type, solid, h, local);
    if (m !== 'wood') weathering(s, bands, local, clad, solid, type);
    for (const q of s.marks) {
      if (q.kind !== 'pipe') mark(bands, q, Math.max(level, facing(s) ? 0 : 1));
      else {
        // Where people pass, pipes stay within the relief of the wall.
        const low = grounded && q.y0 < mass.high[s.i] + 2.1;
        pipe(pen, (q.x0 + q.x1) / 2, q.y0, q.y1 + (s.rail && p.parapet > 0.4 && solid * (p.parapet / p.cap) > 0.3 ? 0.1 : -0.1), low ? 0.029 : 0.029 + (q.seed % 3) * 0.009, 'plastic', PIPES[q.seed % PIPES.length], Math.max(1, tier(s, 0)), q.branches);
        // Joints leak.
        if (level < 3 && q.seed % 7 < 4 && m === 'plaster') {
          const x = (q.x0 + q.x1) / 2;
          for (const y of [q.y0 + (q.y1 - q.y0) * (0.4 + (q.seed % 5) * 0.1), ...q.branches.map((b) => b.y)].slice(0, 3)) drips(pen, bands, x - 0.11, x + 0.11, y, 0.7 + condition * 1.6, 0.26 + condition * 0.2, new Rng(q.seed, y), facing(s) ? 2 : 1, () => y - q.y0);
        }
      }
    }
    for (const b of s.signs) drawBoard(pen, b, tier(s, b.kind === 'parapet' ? s.k1 - 1 : 1), out, { src: 'modelled', address: p.address }, ctx.signs);
    for (const u of s.units) {
      airUnit(pen, u.x, u.y, Math.max(1, tier(s, u.k)));
      if (level < 3 && u.seed % 5 < 3) streak(pen, bands, u.x + 0.3, u.y - 0.05, 0.06, Math.min(1.1, u.y - mass.y[u.k] + 0.6), 0.4);
    }
    if (tier(s, 0) < 3 && s.seen) clutter(s, local);
  }

  /** Window with its arched head, frame or border. */
  function window(s, o, paint, c, trim, detail) {
    drawWindow(pen, o, paint, detail);
    if (o.fill === 'hole') return;
    if (o.head) {
      const w = o.x1 - o.x0;
      const rise = Math.min(archRise(o.head, w), (o.y1 - o.y0) * 0.4);
      archFill(pen, o.head, o.x0, o.x1, o.y1 - 0.03 - rise, o.y1, Math.max(0.06, (o.depth ?? 0.13) - 0.075), paint.plaster, c, trim, Math.max(1, detail), false);
    }
    if (o.box) boxFrame(pen, o, 0.24, trim, detail);
    else if (detail < 3) surround(o, trim, detail);
    else if (!o.flush) pen.front('concrete', o.x0 - 0.05, o.x1 + 0.05, o.y0 - 0.06, o.y0, 0.03, WHITE, 0.95);
  }

  /** Four painted or raised strips around an opening. */
  function border(o, trim, w, d) {
    const faces = d > 0.02 ? F | L | R | T | D : F;
    for (const [a, b, y0, y1] of [[o.x0 - w, o.x0, o.y0, o.y1 + w], [o.x1, o.x1 + w, o.y0, o.y1 + w], [o.x0, o.x1, o.y1, o.y1 + w]]) pen.box('plaster', a, b, y0, y1, 0, d, trim, faces, 0.95);
  }

  /** Border, sill and gable of a window. */
  function surround(o, trim, detail) {
    const rich = !o.quiet && look.shades === 'border';
    const white = trim === palette.trim && p.scheme === 'scheme';
    if (detail < (white ? 3 : 2) && (rich || white || look.cornice || old || (sahi && p.seed % 5 < 3))) {
      const w = rich ? 0.13 : old || white ? 0.12 : 0.09;
      border(o, trim, w, old && detail < 2 ? 0.03 : 0.012);
      if (rich) {
        // A gable or a small cornice stands on the border.
        const [a, b, y] = [o.x0 - w - 0.05, o.x1 + w + 0.05, o.y1 + w];
        pen.box('plaster', a, b, y, y + 0.06, 0, 0.09, trim, F | T | L | R | D, 0.95);
        if (p.seed % 2) {
          const mid = (a + b) / 2;
          const h = Math.min(0.3, (b - a) * 0.2);
          pen.face('plaster', [a + 0.05, y + 0.06, 0.03, b - 0.05, y + 0.06, 0.03, mid, y + 0.06 + h, 0.03], trim, 0.95);
          pen.face('plaster', [a + 0.17, y + 0.085, 0.034, b - 0.17, y + 0.085, 0.034, mid, y + 0.02 + h, 0.034], shade(trim, 0.8), 0.9);
        }
      } else if (old && o.type === 'window') pen.box('plaster', o.x0 - w - 0.04, o.x1 + w + 0.04, o.y1 + w, o.y1 + w + 0.07, 0, 0.09, trim, F | T | L | R | D, 0.95);
    }
    // Sill, kept within the strip in front of the wall. Where the wall stands on the outline itself there is none at eye level.
    if (o.flush) return;
    if (detail < 2) pen.box('concrete', o.x0 - 0.06, o.x1 + 0.06, o.y0 - 0.06, o.y0, 0, 0.06, WHITE, F | T | L | R | D, 0.95);
    else pen.box('concrete', o.x0 - 0.05, o.x1 + 0.05, o.y0 - 0.05, o.y0, 0, 0.05, WHITE, F | T, 0.95);
  }

  /** What frames a door. */
  function doorway(s, o, trim, detail) {
    if (o.balcony) {
      if (look.cornice || old || trim === palette.trim) border(o, trim, 0.09, 0.012);
      return;
    }
    if (portal) carved(o, detail);
    else {
      const w = 0.11;
      if (o.x0 - w > 0.01 && o.x1 + w < s.L - 0.01) border(o, trim, w, 0.03);
    }
  }

  /** Door frame of carved stone or timber: two posts, a lintel with a rosette, a threshold. */
  function carved(o, detail) {
    const m = portal;
    const w = m === 'wood' ? 0.13 : 0.18;
    const c = m === 'wood' ? 0xffe2c4 : WHITE;
    const d = 0.055;
    pen.box(m, o.x0 - w, o.x0, o.y0, o.y1, 0, d, c, F | L | R, 0.9);
    pen.box(m, o.x1, o.x1 + w, o.y0, o.y1, 0, d, c, F | L | R, 0.9);
    pen.box(m, o.x0 - w - 0.05, o.x1 + w + 0.05, o.y1, o.y1 + 0.2, 0, d + 0.012, c, F | L | R | T | D, 0.92);
    if (detail > 0) return;
    pen.box(m, o.x0 - w - 0.05, o.x0 + 0.02, o.y0, o.y0 + 0.3, 0, d + 0.012, c, F | L | R | T, 0.88);
    pen.box(m, o.x1 - 0.02, o.x1 + w + 0.05, o.y0, o.y0 + 0.3, 0, d + 0.012, c, F | L | R | T, 0.88);
    medallion(pen, (o.x0 + o.x1) / 2, o.y1 + 0.1, 0.085, palette.base === 0x9b5547 ? 0xe0a12f : 0xc9503a, 1, d + 0.014);
  }

  /** Column, fin, band or panel of the upper storeys. */
  function rib(s, q, c, trim) {
    const paint = secondColour(p, c, trim);
    if (q.kind === 'band') {
      course(pen, s, q.y0, q.y1, q.d, 'plaster', paint, 0.95, F | T);
      return;
    }
    if (q.kind === 'panel') {
      const holes = s.openings.filter((o) => o.x0 < q.x1 && o.x1 > q.x0).map((o) => ({ x0: o.x0, x1: o.x1, y0: o.y0, y1: o.y1, dim: o.dim }));
      drawWall(pen, q.x0, q.x1, [{ y0: q.y0, y1: q.y1, m: 'plaster', lo: shade(paint, 0.96), hi: paint, aoLo: 0.94, aoHi: 0.95 }], holes, q.d);
      return;
    }
    if (tier(s, 1) > 3 && q.kind === 'column') return;
    pen.box('plaster', q.x0, q.x1, q.y0, q.y1, 0, q.d, q.kind === 'fin' ? trim : paint, F | L | R | (q.d > 0.1 ? T | D : 0), 0.93);
  }

  /** Pots with plants behind the railing. */
  function onBalcony(b, local) {
    const w = b.x1 - b.x0;
    if (local.chance(0.34)) {
      const n = local.int(1, Math.max(1, Math.min(3, Math.floor(w / 1.1))));
      const end = local.chance(0.5) ? 1 : -1;
      for (let i = 0; i < n; i++) {
        const x = (end > 0 ? b.x1 - 0.28 : b.x0 + 0.28) - end * i * 0.36;
        plant(pen, x, b.y, b.depth - 0.24, 0.1, local.range(0.45, 0.8), local, 1);
      }
    }
  }

  /** Base course on the mapped outline, in front of the wall. */
  function plinth(s, street) {
    const floor = mass.y[0];
    const m = p.plinthSkin;
    const stone = m !== 'plaster';
    const base = stone ? WHITE : palette.base;
    const holes = [];
    const cut = street && front.steps && front.steps.z0 < s.inset - 1e-6 ? front.steps : null;
    if (cut) holes.push({ x0: cut.x0, x1: cut.x1, y0: Math.min(cut.foot, floor) - 0.6, y1: floor + 1 });
    if (street && front.door && front.door.sill < floor - 0.02) holes.push({ x0: front.door.x0, x1: front.door.x1, y0: front.door.sill, y1: floor + 1 });
    pen.frame(shifted(s.f, 0, s.inset));
    drawWall(pen, s.e0, s.e1, [{ y0: s.y0, y1: floor, m, lo: mix(base, MUD, 0.5), hi: mix(base, MUD, condition * 0.2), aoLo: 0.4, aoHi: 0.92 }], holes);
    pen.frame(s.f);
    // Ends of the course where the neighbouring wall stands on the outline itself.
    const n = plan.walls.length;
    if (plan.walls[(s.i + 1) % n].inset === 0) pen.face(m, [0, s.y0, 0, s.e0, s.y0, s.inset, s.e0, floor, s.inset, 0, floor, 0], base, [0.4, 0.4, 0.9, 0.9]);
    if (plan.walls[(s.i + n - 1) % n].inset === 0) pen.face(m, [s.e1, s.y0, s.inset, s.L, s.y0, 0, s.L, floor, 0, s.e1, floor, s.inset], base, [0.4, 0.4, 0.9, 0.9]);
    // Ledge; where the floor behind is open it is drawn with that floor.
    const open = [];
    if (street && front.notch && front.kind !== 'shops') open.push([front.notch.x0, front.notch.x1]);
    if (street && front.kind === 'shops') for (const q of front.shops) if (q.kind !== 'stair') open.push([q.x0, q.x1]);
    let x = s.e0;
    const ledge = (a, b) => pen.face(m, [a, floor, s.inset, b, floor, s.inset, Math.min(b, s.L), floor, 0, Math.max(a, 0), floor, 0], stone ? WHITE : mix(base, MUD, 0.25), [0.95, 0.95, 0.75, 0.75]);
    for (const [a, b] of [...open.sort((q, r) => q[0] - r[0]), [s.e1, s.e1]]) {
      if (a > x + 0.01) ledge(x, a);
      x = b;
    }
  }

  /** Verandah, loggia, arcade, entrance niche: a room open to the front. */
  function zone(s, z, c, trim, paint, local) {
    const { x0, x1, y0, y1, depth } = z;
    const detail = tier(s, z.k);
    const ground = z.k === 0;
    const inner = mix(c, WHITE, 0.25);
    const beam = z.niche || z.lobby ? 0 : 0.2;
    const ceiling = z.niche || z.lobby ? y1 : Math.min(mass.y[z.k + 1] - 0.12, y1 + 0.3);
    const m = 'plaster';
    const timber = p.roof !== 'terrace' && mass.y.length === 2;
    const f = pen.f;
    // Everything behind the front plane stands in the light of a porch.
    pen.room = new Porch(f);
    // Side walls, ceiling, beam.
    pen.right(m, x0, -depth, 0, y0, y1, inner, 1, 0.9);
    pen.left(m, x1, -depth, 0, y0, y1, inner, 1, 0.9);
    if (beam > 0) {
      pen.down(m, x0, x1, -beam, 0, y1, c);
      pen.back(m, x0, x1, y1, ceiling, -beam, inner, 1, 0.85);
      pen.right(m, x0, -depth, -beam, y1, ceiling, inner, 0.9, 0.8);
      pen.left(m, x1, -depth, -beam, y1, ceiling, inner, 0.9, 0.8);
    }
    pen.down(timber ? 'wood' : m, x0, x1, -depth, -beam, ceiling, timber ? WHITE : inner);
    if (timber && detail < 2) {
      const n = Math.max(1, Math.round((x1 - x0) / 0.75));
      for (let i = 0; i < n; i++) {
        const x = x0 + ((x1 - x0) * (i + 0.5)) / n;
        pen.box('wood', x - 0.035, x + 0.035, ceiling - 0.09, ceiling, -depth, -beam - 0.004, WHITE, L | R | D, 0.95);
      }
    }
    // Floor.
    const outer = ground && s.inset > 0 ? s.inset : 0;
    const floorSkin = ground && (old || sahi) ? 'stone_paving' : 'concrete';
    const cut = ground && front.steps && front.steps.z0 < s.inset - 1e-6 ? front.steps : null;
    const slab = (a, b, za, zb) => pen.top(floorSkin, a, b, za, zb, y0, WHITE);
    if (cut) {
      slab(x0, cut.x0, -depth, outer);
      slab(cut.x1, x1, -depth, outer);
      slab(cut.x0, cut.x1, -depth, cut.z0);
    } else slab(x0, x1, -depth, outer);
    // Back wall.
    pen.frame(shifted(f, 0, -depth));
    const { back } = z;
    const room = p.dado && ground ? y0 + 0.85 : 0;
    const wallBands = room
      ? [{ y0, y1: room, m, lo: mix(palette.base, inner, 0.15), hi: palette.base, aoLo: 0.9, aoHi: 1 }, { y0: room, y1: ceiling, m, lo: inner, hi: inner, aoLo: 1, aoHi: 0.8 }]
      : [{ y0, y1: ceiling, m, lo: mix(inner, MUD, 0.12), hi: inner, aoLo: 1, aoHi: 0.85 }];
    const flat = level >= 5 && z.k > 0;
    drawWall(pen, x0, x1, wallBands, flat ? [] : back.map((o) => ({ x0: o.x0, x1: o.x1, y0: o.y0, y1: o.y1 })));
    for (const o of back) {
      if (flat) {
        if (o.type === 'door') {
          const [skin, tint] = doorSkin(p, o);
          pen.front(skin, o.x0, o.x1, o.y0, o.y1, 0.012, tint);
        } else {
          flatSurround(pen, p, o, 1e3, trim, 0.006, 0.009, false);
          pair(pen, p, o, 0.013, 0.95);
        }
        continue;
      }
      if (o.type === 'door') drawDoor(pen, { ...o, sill: true, depth: o.depth ?? 0.12 }, paint, detail, o.glazed ? 'glass' : z.k > 0 ? 'panel' : look.door === 'glass' ? 'panel' : look.door);
      else drawWindow(pen, o, paint, detail);
      if (detail < 2 && !o.glazed) {
        if (o.type === 'door') {
          const room0 = o.x0 - 0.24 > x0 && o.x1 + 0.24 < x1;
          if (ground && portal && room0 && o.y1 + 0.22 < ceiling) carved(o, detail);
          else if (room0) border(o, trim, 0.09, 0.02);
        } else surround(o, trim, detail);
      }
      if (ground && detail === 0 && o.type === 'door') {
        if (look.mural) mural(o, x0, x1, y0, y1, back);
        else if (old || sahi) niches(o, x0, x1, y0, back, trim);
      }
    }
    pen.frame(f);
    pen.room = null;

    const arch = z.type === 'arcade' || (z.type === 'verandah' && look.arch !== null && y1 - y0 > 2.6) ? look.arch : null;
    if (arch) {
      // All bays spring from the height the widest one needs. The posts stand flush with the masonry above them.
      const zp = -z.half;
      const widest = Math.max(...z.bays.map(([a, b]) => b - a));
      const spring = y1 - 0.06 - Math.min(archRise(arch, widest), (y1 - y0) * 0.42);
      for (const [a, b] of z.bays) archFill(pen, arch, a, b, spring, y1, 2 * z.half, 'plaster', c, trim, detail, ground);
      for (const x of z.posts) {
        post(pen, 'square', x, zp, z.half, y0, y1, c, trim, detail, true);
        if (detail < 2) pen.box('plaster', x - z.half - 0.05, x + z.half + 0.05, spring - 0.1, spring, zp - z.half - 0.03, zp + z.half + 0.05, trim, F | B | L | R | T | D, 0.9);
        if (detail === 0 && y1 - spring > 0.7) medallion(pen, x, y1 - 0.2, 0.13, trim, detail);
      }
    } else for (const x of z.posts) post(pen, look.post, x, -z.half - 0.02, z.half, y0, y1, p.inCoat(s) ? trim : mix(c, WHITE, 0.35), trim, detail);
    // On large facades one railing runs through behind the posts.
    if (z.rail) for (const [a, b] of detail < 4 ? z.bays : [[x0, x1]]) railing(pen, look.rail, a, b, -0.1, y0, 0.9, look.rail === 'wall' ? c : look.rail === 'baluster' ? (p.inCoat(s) ? trim : c) : palette.grille, trim, detail);
    if (z.type === 'verandah') {
      closure(z, c, trim, detail);
      if (detail === 0) {
        if (look.mural || (sahi && p.seed % 3 === 1)) frieze(x0, x1, y1, trim);
        // A plant or two on the platform, beside a post.
        if (front.closure === 'open' && local.chance(0.3)) {
          const x = local.chance(0.5) ? x0 + 0.25 : x1 - 0.25;
          if (!front.steps || x < front.steps.x0 - 0.25 || x > front.steps.x1 + 0.25) plant(pen, x, y0, -0.3, 0.13, local.range(0.5, 0.9), local, detail);
        }
        const door = back.find((o) => o.type === 'door');
        if (door && rng.fork('jhoti').chance(sahi ? 0.5 : 0.25)) jhoti((door.x0 + door.x1) / 2, y0 + 0.004, -depth + 0.46, Math.min(0.36, depth / 2 - 0.2));
      }
    }
  }

  /** Low wall or grille between the posts of a verandah. */
  function closure(z, c, trim, detail) {
    if (front.closure === 'open') return;
    front.bays.forEach(([a, b], i) => {
      const gate = i === front.entry;
      if (front.closure === 'low') {
        const runs = gate ? [[a, front.steps.x0], [front.steps.x1, b]] : [[a, b]];
        for (const [p0, p1] of runs) if (p1 - p0 > 0.04) {
          pen.box('plaster', p0, p1, z.y0, z.y0 + 0.45, -0.15, -0.03, c, F | B | L | R, 0.85);
          pen.box('plaster', p0, p1, z.y0 + 0.45, z.y0 + 0.51, -0.18, 0, trim, F | B | L | R | T | D, 0.95);
          if (p1 - p0 > 0.3) railing(pen, 'steel', p0, p1, -0.09, z.y0 + 0.51, 0.34, palette.grille, trim, Math.max(1, detail));
        }
        return;
      }
      grille(pen, a, b, z.y0, z.y1, -0.06, palette.grille, p.pattern, detail);
      frame(pen, 'metal_painted', a, b, z.y0, z.y1, 0.04, -0.09, -0.05, palette.grille, detail < 1);
      if (gate) {
        const [g0, g1] = [front.steps.x0, front.steps.x1];
        for (const x of [g0, (g0 + g1) / 2, g1]) pen.box('metal_painted', x - 0.02, x + 0.02, z.y0, Math.min(z.y1, z.y0 + 2.05), -0.09, -0.04, palette.grille, F | L | R, 0.92);
        pen.box('metal_painted', g0, g1, z.y0 + 1, z.y0 + 1.04, -0.09, -0.035, palette.grille, F | T | D, 0.92);
      }
    });
  }

  /**
   * White drawing in rice paste on the floor before a door, as made for the Thursdays of the lunar month Margasira, that is in
   * November and December: a lotus in single strokes, and dots.
   */
  function jhoti(cx, y, cz, r) {
    const white = 0xf4f1e6;
    /** Stroke from a to b as [angle, distance], as wide as a finger. */
    const stroke = (a0, r0, a1, r1, w0, w1) => {
      const [xa, za, xb, zb] = [cx + Math.sin(a0) * r0, cz + Math.cos(a0) * r0, cx + Math.sin(a1) * r1, cz + Math.cos(a1) * r1];
      const len = Math.hypot(xb - xa, zb - za);
      const [nx, nz] = [(zb - za) / len, -(xb - xa) / len];
      pen.face('plaster', [xa - nx * w0, y, za - nz * w0, xb - nx * w1, y, zb - nz * w1, xb + nx * w1, y, zb + nz * w1, xa + nx * w0, y, za + nz * w0], white, 0.9);
    };
    const n = 8;
    for (let i = 0; i < n; i++) {
      const a = (Math.PI * 2 * i) / n;
      for (const s of [-1, 1]) {
        stroke(a, r * 0.2, a + s * 0.27, r * 0.56, 0.005, 0.009);
        stroke(a + s * 0.27, r * 0.56, a, r * 0.95, 0.009, 0.004);
      }
      stroke(a + Math.PI / n - 0.05, r * 0.9, a + Math.PI / n + 0.05, r * 0.9, 0.018, 0.018);
    }
  }

  /** Painted band of triangles along the beam of a verandah. */
  function frieze(x0, x1, y, trim) {
    const [m, z] = ['plaster', 0.004];
    const ground = palette.base === 0x9b5547 ? 0xf6ead0 : 0xa8452f;
    const h = 0.17;
    pen.front(m, x0, x1, y + 0.03, y + 0.03 + h, z, ground, 0.92);
    const n = Math.max(3, Math.min(26, Math.round((x1 - x0) / 0.24)));
    const w = (x1 - x0) / n;
    for (let i = 0; i < n; i++) pen.face(m, [x0 + i * w + 0.015, y + 0.045, z + 0.002, x0 + (i + 1) * w - 0.015, y + 0.045, z + 0.002, x0 + (i + 0.5) * w, y + 0.01 + h, z + 0.002], i % 2 ? 0xf0b83c : trim === WHITE || ground === 0xa8452f ? 0xf6ead0 : 0x9b5547, 0.92);
  }

  /** Niches for lamps on both sides of a door. */
  function niches(o, x0, x1, y0, back, trim) {
    for (const side of [-1, 1]) {
      const x = side < 0 ? o.x0 - 0.42 : o.x1 + 0.42;
      if (x - 0.13 < x0 || x + 0.13 > x1 || back.some((q) => q !== o && q.x0 - 0.1 < x + 0.13 && q.x1 + 0.1 > x - 0.13)) continue;
      const y = y0 + 1.1;
      pen.front('plaster', x - 0.12, x + 0.12, y - 0.03, y + 0.24, 0.004, trim, 0.65);
      pen.face('plaster', [x - 0.12, y + 0.24, 0.004, x + 0.12, y + 0.24, 0.004, x, y + 0.36, 0.004], trim, 0.65);
      pen.front('interior_dark', x - 0.08, x + 0.08, y, y + 0.22, 0.007, WHITE, 0.6);
      pen.face('interior_dark', [x - 0.08, y + 0.22, 0.007, x + 0.08, y + 0.22, 0.007, x, y + 0.3, 0.007], WHITE, 0.6);
    }
  }

  /** Border of dots and small gables around a door, in the manner of rice-paste drawing; no figures. */
  function mural(o, x0, x1, y0, y1, back) {
    const c = palette.base === 0x9b5547 ? WHITE : 0xa8452f;
    const z = 0.004;
    const m = 'plaster';
    const off = portal ? 0.24 : 0.12;
    const w = 0.22;
    for (const side of [-1, 1]) {
      const a = side < 0 ? o.x0 - off - w : o.x1 + off;
      if (a < x0 + 0.03 || a + w > x1 - 0.03 || back.some((q) => q !== o && q.x0 - ((q.leaves ? 0.5 : 0.05) * (q.x1 - q.x0)) < a + w && q.x1 + ((q.leaves ? 0.5 : 0.05) * (q.x1 - q.x0)) > a)) continue;
      pen.front(m, a, a + 0.018, y0 + 0.12, o.y1, z, c, 0.62);
      pen.front(m, a + w - 0.018, a + w, y0 + 0.12, o.y1, z, c, 0.62);
      const n = Math.floor((o.y1 - y0 - 0.2) / 0.2);
      for (let i = 0; i < n; i++) {
        const cy = y0 + 0.24 + i * 0.2;
        const cx = a + w / 2;
        pen.face(m, [cx, cy - 0.075, z, cx + 0.06, cy, z, cx, cy + 0.075, z, cx - 0.06, cy, z], i % 2 ? c : 0xe0a12f, 0.62);
      }
    }
    const low = o.y1 + (portal ? 0.24 : 0.16);
    if (Math.min(y1 - 0.12, low + 0.26) > low + 0.14) {
      const n = Math.max(3, Math.round((o.x1 - o.x0 + 0.3) / 0.17));
      const a = o.x0 - 0.15;
      const step = (o.x1 - o.x0 + 0.3) / n;
      for (let i = 0; i < n; i++) pen.face(m, [a + i * step, low, z, a + (i + 1) * step, low, z, a + (i + 0.5) * step, low + 0.18, z], i % 2 ? c : 0xe0a12f, 0.6);
    }
  }

  /** Floors at which a moulding runs along this wall. */
  function belts(s) {
    if (!s.seen || s.L < 0.6 || !(old || look.cornice || p.band) || (s.openings.length + s.zones.length === 0 && !s.main && !old)) return [];
    const out = [];
    for (let k = Math.max(1, s.k0); k < s.k1; k++) if (mass.y[k] >= mass.high[Math.max(0, s.i)] + HEADROOM) out.push(k);
    return out;
  }

  /** Lines that run along the whole wall. */
  function mouldings(s, c, trim) {
    if (s.L < 0.6) return;
    if (p.inCoat(s) && !old && s.L > 2.4) corners(s, trim);
    if (s.openings.length + s.zones.length === 0 && !s.main && !old) return;
    for (const k of belts(s)) {
      const y = mass.y[k];
      if (look.cornice || old) {
        course(pen, s, y - 0.12, y - 0.04, 0.09, 'plaster', trim);
        if (level === 0 && old) course(pen, s, y - 0.18, y - 0.12, 0.045, 'plaster', c, 0.9, F | D);
      } else if (p.band) course(pen, s, y - (p.inCoat(s) ? 0.2 : 0.16), y, 0.035, 'plaster', trim, 0.95, facing(s) ? F | T | D : F);
    }
    const top = s.y1;
    if (s.rail && (old || look.cornice)) cornice(pen, s, top, old && !p.inCoat(s) ? mix(c, WHITE, 0.35) : trim, old ? 1 : 0.7);
    else if (s.rail && p.parapet > 0.2 && p.band) course(pen, s, top - 0.14, top + 0.02, 0.05, 'plaster', trim, 0.95, facing(s) ? F | T | D : F);
    if (old && s.main && s.k0 === 0 && s.L > 3.4) {
      // Pilasters at both ends of the front, one above the other.
      const w = 0.26;
      for (let k = 0; k < s.k1; k++) {
        const y0 = mass.y[k];
        for (const x of [w / 2 + 0.02, s.L - w / 2 - 0.02]) {
          if (s.openings.some((o) => o.x0 < x + w / 2 + 0.05 && o.x1 > x - w / 2 - 0.05) || s.zones.some((q) => q.k === k && q.x0 < x + w / 2 + 0.05 && q.x1 > x - w / 2 - 0.05)) continue;
          pilaster(pen, x, w, y0, mass.y[k + 1] - (k + 1 === s.k1 ? 0.27 : 0.19), p.inCoat(s) ? trim : mix(c, WHITE, 0.2), trim, tier(s, k));
        }
      }
    }
  }

  /** White strips down both edges of a front in the common coat, as far as nothing is in their way. */
  function corners(s, trim) {
    const w = Math.min(0.24, s.L * 0.06);
    const y0 = s.k0 === 0 ? mass.y[0] : s.y0;
    for (const [a, b] of [[0, w], [s.L - w, s.L]]) {
      const inside = (q) => q.x0 < b && q.x1 > a;
      const from = Math.max(y0, ...s.openings.filter(inside).map((o) => o.y1), ...s.zones.filter(inside).map((o) => o.y1), ...(front.kind === 'shops' && s.main && s.k0 === 0 ? [mass.y[1]] : []));
      if (s.y1 - from > 1) pen.front('plaster', a, b, from, s.y1 - 0.02, 0.004, trim, 0.9, 0.95);
    }
  }

  /** Top of the wall: parapet, coping or the bare edge of the slab. */
  function crown(s, c, trim, type, solid, h, local) {
    const [a, b] = s.rail;
    const y = s.y1;
    if (type === 'slab') {
      // Roof slab a little wider than the walls.
      course(pen, s, y, y + h, Math.min(0.35, Math.max(0.05, s.clear * 0.2)), 'concrete', WHITE, 0.95);
      return;
    }
    // Seen from eight metres below, or more.
    const detail = Math.min(5, level + (facing(s) ? 1 : 2) + (p.levels > 1 ? 1 : 0));
    parapet(pen, s, type === 'bare' ? 'plain' : type, a, b, y, h, tones(c, trim), detail, SOLID[type] === 1 ? openEnds(s) : 0);
    const whole = a < 0.01 && b > s.L - 0.01;
    if (type === 'plain' && whole && p.coping) course(pen, s, y + solid - 0.07, y + solid + 0.03, 0.05, 'plaster', p.band ? trim : mouldOf(c, condition * 0.7), 0.95, facing(s) ? F | T | D : F | T);
    if (type === 'plain' && facing(s) && !p.grand && detail < 2 && h * (p.parapet / p.cap) > 0.6 && b - a > 2.4) {
      // Plants that people put on their parapets.
      if (!s.lines.some((q) => q.k === s.k1) && local.chance(0.16)) for (let i = 0, n = local.int(2, 4), x = a + local.range(0.3, 0.6) * (b - a - 1); i < n; i++) plant(pen, x + i * 0.34, y + h, -0.06, 0.09, local.range(0.3, 0.6), local, 1);
    }
    if (type === 'bare' && detail < 3) {
      const n = Math.max(1, Math.round((b - a) / 3.4));
      for (let i = 0; i <= n; i++) {
        const x = Math.min(b - 0.16, Math.max(a + 0.16, a + ((b - a) * i) / n));
        pen.box('concrete', x - 0.13, x + 0.13, y, y + h + 0.32, -0.3, -0.04, WHITE, F | B | L | R | T, 0.95);
        if (detail < 2 || i % 2) for (const [dx, dz] of [[-0.08, -0.08], [0.08, -0.08], [0.08, 0.08], [-0.08, 0.08]]) pen.wire([x + dx, y + h + 0.3, dz - 0.17, x + dx + local.range(-0.06, 0.06), y + h + local.range(0.8, 1.25), dz - 0.17 + local.range(-0.05, 0.05)], 0.008, 0x7a4c36, 0.95);
      }
    }
  }

  /** Water runs down where something ends: a parapet, a cornice, a sill, the slab of a balcony. */
  function weathering(s, bands, local, clad, solid, type) {
    if (level >= 6 || s.L < 0.6) return;
    const blocks = [...s.openings, ...s.zones, ...s.ribs.filter((q) => q.kind === 'column')];
    /** Free height below y between two places. */
    const roomAt = (y) => (a, b) => {
      let free = 9;
      for (const q of blocks) if (q.x0 < b && q.x1 > a && q.y0 < y) free = Math.min(free, y - q.y1 - 0.03);
      return Math.max(0, free);
    };
    // Old paint has its runs in the texture; tiles and stone stay clean.
    const skins = Array.from({ length: s.k1 - s.k0 }, (_, q) => p.skinOf(s, s.k0 + q));
    const high = skins[skins.length - 1];
    // The new coat of Bada Danda has seen one monsoon, on ledges as old as the house.
    const rain = p.inCoat(s) ? Math.max(condition, 0.2 + 0.3 * p.condition) : condition;
    const dirt = Math.min(0.46, 0.31 + rain * 0.21);
    const long = 0.5 + rain * 1.9;
    const few = level > 1 || !facing(s) ? 1 : 0;
    if (s.y1 - s.y0 > 2 && high.m !== 'plaster_stained' && high.kind !== 'tiles') {
      const free = s.rail && type !== 'slab' && solid * (p.parapet / p.cap) > 0.12;
      // From the coping, and again from below the mouldings at the edge of the roof. Where there are none, straight on.
      const edge = old ? 0.26 : look.cornice ? 0.182 : p.band && s.rail && p.parapet > 0.2 ? 0.14 : 0;
      const top = free ? s.y1 + solid - (type === 'plain' && p.coping ? 0.07 : 0) : null;
      const from = edge || top === null ? [top, s.y1 - (edge || 0.01)] : [null, top];
      const at = [];
      if (rain > 0.08) at.push([0.02, 0.4], [s.L - 0.4, s.L - 0.02]);
      for (let i = 0, n = Math.round((s.L / 5) * Math.max(0, rain - 0.15) * (2 - few)); i < n; i++) at.push([local.range(0.4, s.L - 1), 0]);
      for (const [a, b] of at) {
        const wide = b || a + local.range(0.25, 0.8);
        const n = few ? local.int(1, 2) : local.int(2, 4);
        if (from[0] !== null && a >= s.rail[0] - 0.01 && wide <= s.rail[1] + 0.01) drips(pen, bands, a, wide, from[0], solid * (p.parapet / p.cap), dirt, local, n, () => solid * (p.parapet / p.cap), undefined, p.cap / p.parapet);
        drips(pen, bands, a, wide, from[1], long, dirt, local, n, roomAt(from[1]));
      }
    }
    if (level > 2) return;
    const chance = 0.2 + rain * 0.6;
    // From the mouldings between the storeys, at their ends and where the wall below is bare.
    const under = look.cornice || old ? (old && level === 0 ? 0.18 : 0.12) : p.inCoat(s) ? 0.2 : 0.16;
    const more = local.fork('belts');
    for (const k of belts(s)) {
      const skin = p.skinOf(s, Math.max(s.k0, k - 1));
      if (skin.m === 'plaster_stained' || skin.kind === 'tiles') continue;
      const y = mass.y[k] - under;
      const room = roomAt(y);
      const at = [[0.02, 0.4], [s.L - 0.4, s.L - 0.02]].filter(() => more.chance(chance));
      for (let n = Math.round((s.L / 5) * rain); n > 0 && s.L > 2; n--) {
        const places = [0, 1, 2].map(() => more.range(0.4, s.L - 1)).map((a) => [a, a + 0.15 + 0.4 * more.float()]);
        at.push(places.reduce((q, r) => (room(...r) > room(...q) ? r : q)));
      }
      for (const [a, b] of at) drips(pen, bands, a, b, y, long * 0.8, dirt, more, 2 - few, room);
    }
    for (const o of s.openings) {
      if ((o.type !== 'window' && o.type !== 'ribbon' && o.type !== 'jaali') || o.box) continue;
      const y = o.y0 - (o.type === 'window' ? 0.06 : 0);
      for (const [a, b] of [[o.x0 - 0.05, o.x0 + 0.08], [o.x1 - 0.08, o.x1 + 0.05]]) if (local.chance(chance)) drips(pen, bands, a, b, y, long * 0.7, dirt, local, 1, roomAt(y));
    }
    for (const b of s.balconies) if (local.chance(chance)) {
      const x = local.chance(0.5) ? b.x0 : b.x1 - 0.16;
      drips(pen, bands, x, x + 0.16, b.y - 0.13, 1, dirt, local, 2 - few, roomAt(b.y - 0.13));
    }
  }

  /** Seedlings take root wherever dust stays damp: on sunshades, on ledges, at the foot of a parapet. */
  function weeds(s, local) {
    const ledges = s.shades.filter((q) => !q.porch && !q.hood).map((q) => [q.x0 + 0.08, q.x1 - 0.08, q.y + 0.07, q.depth * 0.3]);
    if (s.rail && (old || look.cornice)) ledges.push([s.rail[0] + 0.1, s.rail[1] - 0.1, s.y1 - 0.01, 0.07]);
    if (!ledges.length) return;
    for (let n = Math.floor((condition - 0.28) * 3.4 + local.float()); n > 0; n--) {
      const [a, b, y, z] = local.pick(ledges);
      weed(pen, local.range(a, b), y, z, local.range(0.16, 0.42), local);
    }
  }

  /**
   * Height for a bundle of cables, some four metres above the street, where it crosses the fewest boards and windows; and how far
   * from the wall it must stay at x to pass in front of what it does cross.
   */
  function wayAlong(s, ground) {
    const things = [
      ...[...s.signs, ...s.openings.flatMap((o) => o.shop?.boards ?? [])].filter((b) => b.kind === 'fascia' || b.kind === 'banner' || b.kind === 'parapet').map((b) => [b.x0, b.x1, b.y0, b.y1, 3, b.z + b.d + (b.nod ?? 0) * (b.y1 - b.y0) + 0.03]),
      ...s.openings.map((o) => [o.x0, o.x1, o.y0, o.y1, 1, 0.05]),
      ...s.zones.map((q) => [q.x0, q.x1, q.y0, q.y1, 0.8, 0.07]),
      ...s.shades.map((q) => [q.x0, q.x1, q.y - 0.04, q.y + 0.1, 1.5, q.depth + 0.03]),
      ...s.balconies.map((b) => [b.x0, b.x1, b.y - 0.16, b.y + 1, 0.9, b.depth + 0.07]),
    ];
    let best = null;
    for (let y = ground + 3.4; y < Math.min(ground + 5.2, s.y1 - 0.1); y += 0.14) {
      let cost = Math.abs(y - ground - 4.1) * 0.3;
      for (const [x0, x1, y0, y1, w] of things) if (y0 < y + 0.08 && y1 > y - 0.2) cost += (x1 - x0) * w;
      if (!best || cost < best.cost) best = { y, cost };
    }
    if (!best) return null;
    const { y } = best;
    return { y, out: (x) => things.reduce((z, [x0, x1, y0, y1, , d]) => (x0 < x + 0.9 && x1 > x - 0.9 && y0 < y + 0.08 && y1 > y - 0.2 ? Math.max(z, d) : z), 0.05) };
  }

  /** Meters and cables. */
  function clutter(s, local) {
    if (shed) return;
    const grounded = s.k0 === 0;
    /** Where the wall itself stands on the outline, anything on it would be in the street, but for what hangs above everybody's head. */
    const flush = grounded && s.inset < 0.05;
    const taken = takenOn(s);
    const free = (x, w, ya, yb) => x - w > 0.02 && x + w < s.L - 0.02 && isFree(taken, x - w, x + w, ya, yb);
    if (grounded && facing(s)) {
      const detail = Math.max(tier(s, 0), 0);
      const y = Math.max(mass.y[0] + 1.3, mass.high[s.i] + 1.4);
      // Supply, telephone and television run along the front from house to house, and with every tenant there is a line more.
      const way = local.chance(0.74) ? wayAlong(s, mass.high[s.i]) : null;
      const up = way ? way.y - 0.04 : Math.min(s.y1, mass.y[1]) - (look.cornice || old ? 0.26 : 0.22);
      if (local.chance(0.78) && !flush) {
        const n = local.weighted([[1, 5], [2, 3], [3, p.levels > 1 ? 2 : 0]]);
        for (const x of [0.36, s.L - 0.36, local.range(0.36, Math.max(0.37, s.L - 0.36))]) {
          const w = 0.085 * n + 0.07;
          if (!free(x, w, y - 0.06, y + 0.5)) continue;
          meterBoard(pen, x, y, n, local.pick([0x8f9598, 0xd8d6cc, 0x6f7f78, 0xb9b4a4]), free(x, 0.03, y, up) ? up : y + 0.62, local, detail);
          break;
        }
      }
      if (way) {
        const hooks = [[0.01, mass.high[s.i] + 4.1, 0.05]];
        const spans = Math.max(1, Math.round(s.L / 3.3));
        for (let q = 1; q < spans; q++) hooks.push([(s.L * q) / spans, way.y + local.range(-0.05, 0.05), way.out((s.L * q) / spans)]);
        if (spans < 2) hooks.push([s.L / 2, way.y, way.out(s.L / 2)]);
        bundle(pen, [...hooks, [s.L - 0.01, mass.high[s.i] + 4.1, 0.05]], p.grand ? local.int(3, 6) : local.int(3, 4), local, p.grand && detail === 0 ? 3 : 2);
      }
    }
  }

  /** Flight of steps at the entrance. */
  function steps() {
    const q = front.steps;
    if (!q || q.n === 1) return;
    const w = p.main;
    pen.frame(w.f);
    const m = old || sahi ? 'stone_khondalite' : 'concrete';
    const inside = q.z0 < w.inset - 1e-6;
    if (inside) {
      // Cheeks of the cut in the platform.
      const skin = p.plinthSkin;
      const c = skin === 'plaster' ? palette.base : WHITE;
      pen.right(skin, q.x0, q.z0, q.z1, q.foot - 0.5, mass.y[0], c, 0.45, 0.8, 0.8);
      pen.left(skin, q.x1, q.z0, q.z1, q.foot - 0.5, mass.y[0], c, 0.45, 0.8, 0.8);
    }
    for (let k = 1; k <= q.n; k++) {
      const top = q.foot + q.rise * k;
      const z = q.z1 - (k - 1) * q.tread;
      // Outside, the last riser is the face of the platform.
      if (k === q.n && !inside) return;
      pen.front(m, q.x0, q.x1, k === 1 ? q.foot - 0.5 : top - q.rise, top, z, WHITE, k === 1 ? 0.55 : 0.7, 0.85);
      if (k === q.n) return;
      pen.top(m, q.x0, q.x1, z - q.tread, z, top, WHITE, 0.72, 0.98);
      if (inside) continue;
      pen.left(m, q.x0, z - q.tread, z, q.foot - 0.5, top, WHITE, 0.6, 0.85);
      pen.right(m, q.x1, z - q.tread, z, q.foot - 0.5, top, WHITE, 0.6, 0.85);
    }
  }

  function roofs() {
    const rings = [plan.body, ...plan.holes];
    const c = palette.roof;
    const top = mass.top + (look.parapet === 'slab' ? p.parapet : 0);
    const covering = (first) => ({ c: p.roofColour, under: WHITE, wall: (i) => p.skinOf(strips[first + i], strips[first + i].k1 - 1) });
    if (mass.step?.cover === 'tile') drawLeanTo(pen, plan, p, mass, 0, covering(0));
    else if (mass.step) drawTerrace(pen, [plan.body], mass.y[mass.step.from], c);
    if (roof) {
      drawPitched(pen, roof, 0, covering(roof.base.first));
      if (plan.holes.length) drawTerrace(pen, rings, mass.top - 0.05, c);
    } else drawTerrace(pen, mass.step ? [mass.step.ring] : rings, top, c);
    for (const hole of plan.holes) courtyard(hole);
    drawBoxes(pen, plan, p, mass, 0, { stair: p.skinOf.stair, signs: ctx.signs, out });
    drawThings(pen, p, mass, level > 1 ? 1 : 0);
  }

  function courtyard(hole) {
    const c = palette.wall;
    const n = hole.length;
    for (let i = 0; i < n; i++) {
      const a = hole[i];
      const b = hole[(i + 1) % n];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 0.02) continue;
      pen.frame({ ox: b[0], oz: b[1], ux: (a[0] - b[0]) / len, uz: (a[1] - b[1]) / len, nx: (b[1] - a[1]) / len, nz: -(b[0] - a[0]) / len });
      pen.front('plaster', 0, len, mass.base, mass.crown, 0, c, 0.5, 0.95);
    }
  }
}
