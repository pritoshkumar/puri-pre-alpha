// How much daylight gets into rooms that are open to the street. A shop is drawn two metres deep and stands for one of four
// metres that is full of goods, so everything in it gets the light it would have there; what stands in a verandah or under an
// awning gets less than what stands in the street. A room set in the pen (`pen.room`) turns the visibility of every vertex into
// what has to be handed to the renderer, so that this share of the light on the outer wall arrives.
//
// MODELLED. The shares for shops come from a calculation, not from a measurement in Puri: a room of 3 x 4 x 2.6 m whose surfaces
// reflect 30 %. At the counter 0.43 of the light outside, on the side wall 0.29 one metre inside and 0.10 one metre before the
// back, on the back wall 0.16; behind an awning and goods 0.09, 0.12, 0.04 and 0.07.

import { MATERIAL_KEYS } from '../shared/material_keys.js';

const LINEAR = Float64Array.from({ length: 256 }, (_, i) => (i / 255) ** 2.2);
const luminance = (c) => 0.2126 * LINEAR[(c >> 16) & 255] + 0.7152 * LINEAR[(c >> 8) & 255] + 0.0722 * LINEAR[c & 255];
/** Share of the light that a material reflects before it is tinted. */
const BASE = new Map(Object.entries(MATERIAL_KEYS).map(([key, { color }]) => [key, luminance(color)]));
export const reflects = (material) => BASE.get(material) ?? 0.8;

/** What the renderer makes of a visibility `a` on something that reflects `d`: light bounces (shade() in src/render/shaders.js). */
export const arriving = (a, d) => Math.max(a, ((a * (2.0404 * d - 0.3324) - 4.7951 * d + 0.6417) * a + 2.7552 * d + 0.6903) * a);

/** The visibility to hand over for the share `s` to arrive: arriving() backwards. */
export function handOver(s, d) {
  const [a3, a2, a1] = [2.0404 * d - 0.3324, 0.6417 - 4.7951 * d, 2.7552 * d + 0.6903];
  let a = s / a1;
  for (let i = 0; i < 3; i++) a -= (((a3 * a + a2) * a + a1) * a - s) / ((3 * a3 * a + 2 * a2) * a + a1);
  return Math.min(s, a);
}

const WARM = [1, 0.8, 0.5];
/**
 * What more the goods at the opening of a shop get than the calculation gives, twice as much behind an awning, and none from the middle
 * of the room on. Where daylight ends the picture is darker than the eye finds it (TONE in src/render/renderer.js), and goods are what
 * one looks at.
 */
export const GOODS = 0.5;

class Shaded {
  /** @param {import('./pen.js').Frame} f frame of the wall that the room opens to; `z`: where in it the opening is */
  constructor(f, z = 0) {
    this.f = f;
    this.z = z;
    /** The visibility that a drawing gives to what lies free: shelves in the back are drawn darker than goods in front. */
    this.full = 1;
    this.tint = 0;
  }

  /**
   * @param {number} base what the material reflects @param {number} nx normal, in the world
   * @param {number} c tint @param {number} ao visibility among the things around it
   * @returns {number} the visibility to hand over; the tint to go with it is in `tint`
   */
  visibility(base, x, y, z, nx, ny, nz, c, ao) {
    const { f } = this;
    const inside = this.z - ((x - f.ox) * f.nx + (z - f.oz) * f.nz);
    const s = this.share(inside > 0 ? inside : 0, y, nx * f.nx + nz * f.nz, ny) * Math.min(1.2, ao / this.full);
    this.tint = c;
    return handOver(s, base * luminance(c));
  }
}

/** Fractions of the light by the way a surface faces: out of the room, up, down, to the side or into the room. */
const facing = (out, up, front, back, top, under, side) => {
  const o = out * out;
  const u = up * up;
  return o * (out > 0 ? front : back) + u * (up > 0 ? top : under) + Math.max(0, 1 - o - u) * side;
};

/** A shop, or the well of a staircase. */
export class Room extends Shaded {
  /**
   * @param {{depth: number, y0: number, y1: number, cover?: number, lamp?: {x: number, y: number, z: number, power: number} | null}} o
   *   `depth` as drawn; `cover`: 1 behind an awning and between goods, 0 for a bare opening; `lamp`: in the frame of the wall
   */
  constructor(f, { depth, y0, y1, cover = 0, lamp = null }) {
    super(f);
    this.deep = 4 / depth;
    this.y0 = y0;
    this.h = y1 - y0;
    this.cover = cover;
    /** GOODS while they are drawn, 0 for the room itself. */
    this.goods = 0;
    this.lamp = lamp && { x: f.ox + f.ux * lamp.x + f.nx * lamp.z, y: lamp.y, z: f.oz + f.uz * lamp.x + f.nz * lamp.z, power: lamp.power };
  }

  share(inside, y, out, up) {
    const v = Math.min(4, inside * this.deep);
    const c = this.cover;
    const side = 0.5 * Math.exp(-0.53 * v);
    const s = facing(out, up,
      (0.15 + 0.4 * Math.exp(-v / 1.1)) * (1 - 0.55 * c), 0.05 * (1 - 0.4 * c),
      side * (1 - (0.79 - 0.2 * Math.min(1, v)) * c), side * 0.62 * (1 - 0.5 * c), side * (1 - 0.59 * c));
    // Light comes in below the lintel, so it is darkest under the ceiling.
    const t = Math.max(0, Math.min(1, (y - this.y0) / this.h));
    return s * (1.08 - 0.3 * t * t) * (1 + this.goods * (1 + c) * Math.max(0, 1 - v / 2));
  }

  visibility(base, x, y, z, nx, ny, nz, c, ao) {
    const { lamp } = this;
    if (lamp === null) return super.visibility(base, x, y, z, nx, ny, nz, c, ao);
    const day = super.visibility(base, x, y, z, nx, ny, nz, c, ao);
    const [dx, dy, dz] = [lamp.x - x, lamp.y - y, lamp.z - z];
    const r2 = dx * dx + dy * dy + dz * dz;
    const r = Math.sqrt(r2) + 1e-6;
    const fade = Math.max(0, 1 - r / 2.4);
    // Half of it comes straight from the lamp, half from what is lit around it.
    const lit = (lamp.power * fade * (0.35 + 0.65 * Math.max(0, (dx * nx + dy * ny + dz * nz) / r))) / (r2 + 0.04);
    if (lit < 0.004) return day;
    const d = base * luminance(c);
    const s = arriving(day, d);
    const w = lit / (lit + s);
    const k = (i, shift) => Math.round(((c >> shift) & 255) * (1 - w + w * WARM[i]));
    this.tint = (k(0, 16) << 16) | (k(1, 8) << 8) | k(2, 0);
    return handOver(Math.min(1, s + lit), d);
  }
}

/** A verandah, a gallery, an entrance; or the ground under an awning whose edge is at depth z of the frame. */
export class Porch extends Shaded {
  /** @param {{z?: number, open?: number}} [o] `open`: 1 with open sides, as under an awning */
  constructor(f, { z = 0, open = 0 } = {}) {
    super(f, z);
    this.least = 0.05 * open;
  }

  share(inside, y, out, up) {
    const e = Math.exp(-inside / 0.8);
    return this.least + facing(out, up, 0.34 + 0.46 * e, 0.24, 0.3 + 0.5 * e, 0.2 + 0.25 * e, 0.28 + 0.42 * e);
  }
}
