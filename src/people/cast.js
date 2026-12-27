// The cast: invented, ordinary people. Each entry says what somebody looks like and wears; names are descriptions, not
// persons. No sacred roles and no signs of caste or sect are shown; the guard wears plain khaki without badges.
//
// A character is one mesh per level of detail; what varies between people who share it is the palette (skin, hair, cloth)
// and the size, chosen per person from a seed. See buildCharacter() and paletteOf().

import { Rng } from '../shared/rng.js';
import { addArm, addFootwear, addLeg } from './extremities.js';
import { Form } from './form.js';
import * as wear from './garments.js';
import { Head } from './head.js';
import { coarseFigure } from './coarse.js';
import { clamp, lerp, smoothstep } from './mathx.js';
import { MATERIAL_KEYS } from '../shared/material_keys.js';
import { addBackpack, addCarriedBag, addHeadLoad, addShoulderBag, addStick } from './props.js';
import { MATERIAL, REGION, SLOT, SkinnedMeshBuilder } from './skinned_mesh.js';
import { simplify } from './simplify.js';
import { THINGS, buildThing, thingColours, thingLabel } from './things.js';
import { BODY_JOINTS, JOINT } from './skeleton.js';

/** Triangles per level of detail (docs/ARCHITECTURE.md, section 9: 5,000 / 1,200 / 250), and for people beyond some 60 m. */
export const TRIANGLES = Object.freeze([4950, 1200, 250, 90]);

// --- colours --------------------------------------------------------------------------------------------------

/** Lightest skin of a person (palms); the rest is darker by SKIN in the mesh. */
const SKINS = [[0x7c5039, 2], [0x8d5d43, 4], [0x99674a, 5], [0xa57151, 5], [0xb07a5a, 4], [0xbb8667, 3], [0xc79474, 1]];
/** Nearly black: what light there is on dark hair is the sky's, which the material mirrors. */
const HAIR = [[0x0b0908, 5], [0x100c0a, 5], [0x18120e, 2]];
const GREYING = [[0x4f4844, 3], [0x7d766f, 3], [0x2a221e, 2]];
const GREY = [[0xb9b4ac, 4], [0xd3cfc8, 3], [0x8d8680, 3]];
// Clothes, each with how often it is worn. In sunlight a colour is displayed lighter by a third and stronger than it is written
// here. Most shirts are white, pale blue or grey, most trousers dark; yellow and orange are rare.
const SHIRTS = [
  [0xd6d4ce, 4], [0xd0c8b6, 2], [0xa5b8ca, 3.5], [0xaeb1b2, 2], [0x788694, 1.5], [0xc0b398, 1.2], [0xabb7a7, 0.8], [0x283248, 1.2], [0x393b3f, 1],
  [0x64282c, 0.8], [0x2a4034, 0.6], [0x655040, 0.8], [0x928da0, 0.5], [0x84463a, 0.4], [0x9c7c40, 0.25],
];
const TROUSERS = [[0x1f2228, 3], [0x1b2130, 2.5], [0x25221f, 2], [0x2c2a28, 1.5], [0x18191c, 1.5], [0x4b443a, 1.2], [0x655d50, 1.4], [0x777062, 0.9]];
const TEES = [
  [0x232f45, 2], [0x1f2023, 2], [0xd0cec8, 1.5], [0x787d83, 1.5], [0x682328, 1], [0x2c4a3c, 0.8], [0x7694ae, 0.8], [0x8a3d38, 0.5], [0x365c60, 0.6],
  [0x4e364c, 0.4], [0xa07c38, 0.3],
];
const JEANS = [[0x2a3446, 3], [0x35445c, 2], [0x1e1f23, 2], [0x51647e, 0.8], [0x5a554b, 1]];
const KURTAS = [[0xd8d4c8, 3], [0xcfc4ac, 2.2], [0x9dadbd, 1.4], [0xb0a183, 1.2], [0x79867a, 0.8], [0x682b2b, 0.7], [0x425167, 1], [0xab8c7a, 0.6], [0x2e3135, 0.5], [0x8d8f92, 0.6]];
const WHITES = [[0xd9d5ca, 1], [0xd2cdbf, 1], [0xcbc6ba, 1]];
const LUNGIS = [[0x304a70, 2], [0x582d2e, 1.5], [0x305145, 1], [0x544c3f, 1], [0xc8c2b4, 1], [0x4a455a, 0.8]];
const GAMUCHAS = [[[0x92382c, 0x661c1e], 2], [[0xc2b8a5, 0x8c3029], 2], [[0x822a28, 0xc8c0b0], 1], [[0x5a6c44, 0xc2b8a5], 0.8], [[0x9a5a3b, 0x722a2a], 0.5]];
const SHOES = [0x3f2a1e, 0x4c3224, 0x26211f, 0x5f4430, 0x2a3042];
const BAGS = [0x5c4e38, 0x74352c, 0x33465c, 0x425a40, 0x92753f, 0x2e2b28, 0x26282d];
/** Saris: cloth, border, end piece, blouse. Colours that the Odisha weaves are sold in; see docs/references/people.md. */
const SARIS = [
  [[0x5a1a2a, 0x8c7a54, 0x8c7a54, 0x4a1622], 3], [[0x1f4636, 0x7a2a24, 0x7a2a24, 0x5a211d], 2.5], [[0x212e4b, 0x88774f, 0x88774f, 0x1c273f], 2],
  [[0x1f1c1f, 0x842622, 0x842622, 0x681f1c], 2.5], [[0x293a5c, 0x661f2c, 0x661f2c, 0x521a26], 1.5], [[0x842a54, 0x38162e, 0x38162e, 0x38162e], 1.5],
  [[0x88241f, 0x1d1917, 0x1d1917, 0x211c1a], 1.5], [[0xcac0ac, 0x802829, 0x802829, 0x742425], 1.5], [[0x64412f, 0xbcb098, 0x462219, 0x4f331f], 1.2],
  [[0x43334f, 0x82704a, 0x745f3e, 0x362a41], 1], [[0x285657, 0x8c5030, 0x8c5030, 0x214848], 1], [[0x9e666f, 0x601626, 0x601626, 0x66222f], 1],
  [[0x6a7c8f, 0x2a374e, 0x2a374e, 0x334156], 1], [[0x565a37, 0x762a22, 0x762a22, 0x5a241e], 0.8], [[0x9c7434, 0x661a26, 0x661a26, 0x5a1822], 0.6],
  [[0x9c562c, 0x621628, 0x621628, 0x661c28], 0.5],
];
/** Many wear a blouse in a colour of its own instead of that of the border. */
const BLOUSES = [[0x1d1a1a, 3], [0x5a1a24, 2], [0x1f3d30, 1.5], [0x222c46, 1.5], [0x7c6a44, 1], [0x842622, 1], [0xc4bba8, 1], [0x56314e, 0.8], [0x5a4632, 0.8]];
const PALE_SARIS = [[[0xd6d0c2, 0x7a2430, 0x7a2430, 0xcfc8ba], 1], [[0xd0c9ba, 0x3f5b46, 0x3f5b46, 0xc9c2b4], 1], [[0xc6bdab, 0x4e4468, 0x4e4468, 0xbeb5a3], 1], [[0xd9d3c6, 0x8a7038, 0x8a7038, 0xd0cabd], 0.7]];
/** Kameez or kurti, trousers, trimming, dupatta. */
const SUITS = [
  [[0x285a58, 0xc2b69c, 0x9c783a, 0xa48549], 1], [[0x742a3b, 0xc6bfb0, 0x9c844c, 0xbca884], 1.5], [[0x2d3c64, 0xb6b1a5, 0x8c5030, 0x92684a], 1.2], [[0xa8843f, 0x582630, 0x582630, 0x662d37], 0.35],
  [[0x53693e, 0xc3bcaa, 0xc3bcaa, 0xb09f74], 0.8], [[0x9c606a, 0x462f3d, 0x462f3d, 0xbc9fa2], 1], [[0x3d3255, 0x24222b, 0x8c7d9f, 0x8c7d9f], 1], [[0xc3b9a6, 0x2a364a, 0x743a37, 0x743a37], 1.2],
  [[0x222327, 0x842b3a, 0x9c9c99, 0x842b3a], 1.2], [[0x798c9e, 0xc8c4bb, 0x384961, 0xc8c4bb], 1],
];
const FROCKS = [
  [[0x984657, 0xc2b6a2], 1], [[0xa8863c, 0x763828], 0.5], [[0x446d82, 0xc2bcae], 1.2], [[0x627a49, 0xc8bfaa], 0.8], [[0xa47354, 0x592e24], 0.7], [[0x92749f, 0xc8c1c8], 0.8], [[0xc2bbac, 0x92474f], 0.8],
];

const pick = (rng, list) => (Array.isArray(list[0]) ? weighted(rng, list) : rng.pick(list));

/** The same as rng.weighted(), but without an iterator for every entry: a newcomer tries on up to fourteen looks. */
function weighted(rng, list) {
  let total = 0;
  for (let k = 0; k < list.length; k++) total += list[k][1];
  let r = rng.float() * total;
  for (let k = 0; k < list.length; k++) {
    r -= list[k][1];
    if (r < 0) return list[k][0];
  }
  return list[list.length - 1][0];
}
/** The same dye comes out a little different on every cloth, and fades. */
const dyed = (rng, colour) => {
  const all = rng.range(0.88, 1.1);
  return [16, 8, 0].reduce((sum, bits) => sum | (clamp(Math.round(((colour >> bits) & 255) * all * rng.range(0.96, 1.04)), 0, 255) << bits), 0);
};
const base = (rng, hair) => {
  const p = new Array(8).fill(0xffffff);
  p[SLOT.SKIN] = weighted(rng, SKINS);
  p[SLOT.HAIR] = weighted(rng, hair);
  p[SLOT.FOOTWEAR] = pick(rng, SHOES);
  return p;
};
const colours = {
  shirt: (rng, p, trousers = TROUSERS) => {
    p[SLOT.UPPER] = dyed(rng, pick(rng, SHIRTS));
    p[SLOT.LOWER] = trousers === TROUSERS ? dyed(rng, pick(rng, trousers)) : pick(rng, trousers);
    p[SLOT.ACCENT] = p[SLOT.LOWER];
    p[SLOT.DRAPE] = pick(rng, BAGS);
  },
  tee: (rng, p) => {
    p[SLOT.UPPER] = dyed(rng, pick(rng, TEES));
    p[SLOT.LOWER] = pick(rng, JEANS);
    p[SLOT.ACCENT] = p[SLOT.UPPER];
    p[SLOT.DRAPE] = pick(rng, BAGS);
  },
  kurta: (rng, p) => {
    p[SLOT.UPPER] = dyed(rng, pick(rng, KURTAS));
    p[SLOT.LOWER] = pick(rng, WHITES);
    [p[SLOT.DRAPE], p[SLOT.ACCENT]] = pick(rng, GAMUCHAS);
  },
  lungi: (rng, p) => {
    p[SLOT.UPPER] = dyed(rng, pick(rng, SHIRTS));
    p[SLOT.LOWER] = dyed(rng, pick(rng, LUNGIS));
    [p[SLOT.DRAPE], p[SLOT.ACCENT]] = pick(rng, GAMUCHAS);
  },
  sari: (rng, p, list = SARIS) => {
    [p[SLOT.LOWER], p[SLOT.ACCENT], p[SLOT.DRAPE], p[SLOT.UPPER]] = pick(rng, list).map((c) => dyed(rng, c));
    if (list === SARIS && rng.chance(0.55)) p[SLOT.UPPER] = dyed(rng, pick(rng, BLOUSES));
  },
  suit: (rng, p) => {
    [p[SLOT.UPPER], p[SLOT.LOWER], p[SLOT.ACCENT], p[SLOT.DRAPE]] = pick(rng, SUITS).map((c) => dyed(rng, c));
    if (rng.chance(0.4)) p[SLOT.LOWER] = dyed(rng, pick(rng, [0xc6bfb0, 0x1f1f22, 0x27304a, 0x6b6258]));
  },
  frock: (rng, p) => {
    [p[SLOT.UPPER], p[SLOT.ACCENT]] = pick(rng, FROCKS).map((c) => dyed(rng, c));
    p[SLOT.LOWER] = pick(rng, [p[SLOT.ACCENT], 0x2c2e33, 0xc8c1b2]);
    p[SLOT.DRAPE] = p[SLOT.ACCENT];
  },
};

// --- dressing -------------------------------------------------------------------------------------------------

/** How far leggings are off the leg, metres. */
const SLIM = 0.0045;
/** Under a long garment there is a leg from here down: it shows when the foot is lifted behind. Metres above the hem. */
const LOWER_LEG = 0.2;

/** Puts one figure together and keeps the notes the coarse levels need. */
class Dresser {
  constructor(name, { rig, build, face }) {
    this.form = new Form(rig, build);
    this.head = new Head(this.form, face);
    this.mb = new SkinnedMeshBuilder();
    this.props = new SkinnedMeshBuilder();
    this.rng = new Rng('people/cast', name);
    /** @type {import('./coarse.js').Plan} */
    this.plan = { skirt: null, edges: [], cuffs: [], hem: null };
    this.over = () => 0.012 * this.form.k;
    this.size = this.form.k;
  }

  face(o = {}, hair = {}, { ears = {}, brows = 1, moustache = 0, beard = 0, bun = null, braid = null, spectacles = false, bindi = false } = {}) {
    const { mb, head } = this;
    mb.inRegion(REGION.HEAD, () => {
      head.addFace(mb, { brows: typeof brows === 'number' ? brows : brows.thickness, moustache, hair: hair.style, beard: beard ? (this.form.rigName.startsWith('elder') ? 'white' : 'dark') : null, ...o });
      head.addEars(mb, ears);
      head.addEyebrows(mb, typeof brows === 'number' ? { thickness: brows } : brows);
      if (bindi) head.addBindi(mb, bindi === true ? {} : bindi);
      if (moustache) head.addMoustache(mb, { thickness: 0.0032 * moustache });
      if (beard) head.addBeard(mb, { thickness: beard });
      if (hair.style !== 'bald') head.addHair(mb, { ...hair, rng: this.rng.fork('hair') });
      if (bun) head.addBun(mb, bun);
      if (spectacles) head.addSpectacles(mb, {});
    });
    if (braid) mb.inRegion(REGION.COVER, () => head.addBraid(mb, braid));
    this.knot = Boolean(bun);
    return this;
  }

  #sleeves(end) {
    const { upperArm, foreArm } = this.form.body;
    const { mb, form } = this;
    const edge = end + 0.04;
    if (edge < upperArm + foreArm - 0.02) this.plan.cuffs.push(edge);
    mb.inRegion(REGION.ARM_L, () => addArm(mb, form, 'l', end));
    mb.inRegion(REGION.ARM_R, () => addArm(mb, form, 'r', end));
  }

  shirt(o = {}) {
    wear.addNeck(this.mb, this.form, { neck: o.collar === 'round' ? 'tee' : 'shirt' });
    const { sleeveEnd, ease } = wear.addShirt(this.mb, this.form, { rng: this.rng.fork('shirt'), ...o });
    this.over = ease;
    this.plan.edges.push(this.form.y(o.length ?? -0.14));
    this.#sleeves(sleeveEnd);
    return this;
  }

  tunic(o) {
    wear.addNeck(this.mb, this.form, { down: o.neck === 'round' ? 0.78 : 0.86, neck: o.neck });
    const hem = o.hem * this.form.body.stature;
    const { sleeveEnd, ease } = wear.addTunic(this.mb, this.form, { rng: this.rng.fork('tunic'), ...o, hem });
    this.over = ease;
    this.plan.skirt = hem;
    this.#sleeves(sleeveEnd);
    return this;
  }

  trousers({ hem = 0.03, wide = 1, tight = false, crease = 0.005, under = false, ...o } = {}) {
    const { form, mb, size } = this;
    const at = hem < 0.1 ? hem * size : hem * form.body.stature;
    const loose = (f) => (0.012 + 0.013 * f) * wide * size;
    // As far as a kurta or kameez covers them they are slim, or they would come through it at every step.
    const { skirt } = this.plan;
    const shown = (f) => smoothstep(skirt, skirt - 0.13 * size, lerp(form.body.hip - 0.1 * size, at, f));
    const ease = tight ? () => SLIM * size : under && skirt !== null ? (f) => lerp(SLIM * size, loose(f), shown(f)) : loose;
    wear.addTrousers(mb, form, { hem: at, rng: this.rng.fork('trousers'), ease, break: hem < 0.1 ? crease * size : 0, waist: under ? 0.1 : 0.16, seat: (under ? 0.006 : 0.009) * size, ...o });
    this.plan.hem = at;
    this.legsFrom = at + 0.05;
    return this;
  }

  dhoti({ hem = 0.075, ...o } = {}) {
    const at = hem * this.form.body.stature;
    wear.addDhoti(this.mb, this.form, { hem: at, rng: this.rng.fork('dhoti'), border: 0.018, from: this.plan.skirt === null ? null : this.plan.skirt + 0.05, ...o });
    this.plan.hem = at;
    this.legsFrom = at + 0.06;
    return this;
  }

  lungi({ hem = 0.055 } = {}) {
    const at = hem * this.form.body.stature;
    wear.addWrap(this.mb, this.form, { hem: at, rng: this.rng.fork('lungi'), overlap: 0.05, waist: 0.24, width: 1.08, depth: 1.16 });
    this.plan.skirt = at;
    this.legsFrom = at + LOWER_LEG * this.form.k;
    return this;
  }

  /** Sari over a blouse; `cover`: its end is drawn over the head. */
  sari({ hem = 0.024, pleats = 6, border = 0.05, sleeve = 0.6, cover = false } = {}) {
    const { mb, form, rng } = this;
    wear.addNeck(mb, form, { down: 0.74, neck: 'blouse' });
    const { sleeveEnd } = wear.addBlouse(mb, form, { rng: rng.fork('blouse'), sleeve });
    const at = hem * form.body.stature;
    wear.addWrap(mb, form, { hem: at, rng: rng.fork('sari'), pleats, border: border * form.k, line: 0.008 });
    wear.addPallu(mb, form, { rng: rng.fork('pallu'), tail: !cover });
    if (cover) wear.addHeadCover(mb, form, this.head, { rng: rng.fork('cover'), knot: this.knot });
    this.plan.skirt = at;
    this.plan.edges.push(form.y(0.31), at + border * form.k);
    this.legsFrom = at + LOWER_LEG * form.k;
    this.#sleeves(sleeveEnd);
    return this;
  }

  feet(style) {
    const { mb, form } = this;
    for (const side of ['l', 'r']) {
      mb.inRegion(side === 'l' ? REGION.LEG_L : REGION.LEG_R, () => {
        if (style !== 'shoes' || (this.plan.hem ?? 0) > 0.06) addLeg(mb, form, side, this.legsFrom);
        addFootwear(mb, form, side, style);
      });
    }
    return this;
  }

  shoulderCloth(o = {}) {
    wear.addShoulderCloth(this.mb, this.form, { over: this.over, ...o });
    return this;
  }

  neckCloth(o = {}) {
    wear.addNeckCloth(this.mb, this.form, { over: this.over, ...o });
    return this;
  }

  headCloth() {
    this.mb.inRegion(REGION.HEAD, () => wear.addHeadCloth(this.mb, this.form, this.head, {}));
    return this;
  }

  cap() {
    this.mb.inRegion(REGION.HEAD, () => wear.addCap(this.mb, this.form, this.head, {}));
    return this;
  }

  carry(what, o = {}) {
    const { props, form, head, over } = this;
    if (what === 'stick') addStick(props, form, 'r', { length: 0.525 * form.body.stature, ...o });
    if (what === 'bag') addCarriedBag(props, form, o.side ?? 'r', o);
    if (what === 'shoulder bag') addShoulderBag(props, form, { over, ...o });
    if (what === 'backpack') addBackpack(props, form, { over, ...o });
    if (what === 'head load') addHeadLoad(props, form, head, o);
    return this;
  }
}

const WOMAN = { scale: 0.94, jaw: 0.92, width: 0.985, nose: 0.86, noseWidth: 0.93, lips: 1.15, eyes: 1.04, brow: 0.3 };
const LIPS = { lipTint: [0.88, 0.58, 0.57] };
const STUD = { stud: { radius: 0.0028, colour: [0.85, 0.66, 0.3] } };

/**
 * @typedef {object} Character
 * @property {string} label
 * @property {string} rig          skeleton (skeleton.js RIGS)
 * @property {number} age          for the gait
 * @property {boolean} male        for the gait
 * @property {string[]} parts      what the crowd may use it for: resident, visitor, pilgrim, traveller, vendor, driver, puller, child, elder
 * @property {string} manner       set of clips it needs (clips.js): plain, stick, bag, strap, load
 * @property {boolean} wrapped     wears a sari or a lungi, and walks accordingly
 * @property {number} weight       how often it is seen
 */

/** @type {Record<string, Character & {build?: object, face: object, dress: (d: Dresser) => void, colour: (rng: Rng) => number[]}>} */
const WARDROBE = {
  man_shirt: {
    label: 'man in shirt and trousers', rig: 'man', age: 36, male: true, parts: ['resident', 'visitor', 'pilgrim', 'vendor', 'driver', 'traveller'], manner: 'plain', weight: 10,
    build: { girth: 1 }, face: { long: 1.02, hook: 0.4 },
    dress: (d) => d.face({ stubble: 0.5 }, { style: 'side' }, { moustache: 1 }).shirt().trousers().feet('band'),
    colour: (rng) => { const p = base(rng, HAIR); colours.shirt(rng, p); return p; },
  },
  man_rolled: {
    label: 'man in rolled-up sleeves', rig: 'man', age: 44, male: true, parts: ['resident', 'visitor', 'pilgrim', 'vendor'], manner: 'plain', weight: 8,
    build: { girth: 1.1, belly: 0.035, limbs: 1.04 }, face: { jaw: 1.13, width: 1.06, long: 0.97, cheeks: 0.7, square: 0.5, nose: 1.1, noseWidth: 1.16, lips: 0.92, brow: 1.3, aged: 0.25, forehead: 0.006 },
    dress: (d) => d.face({ stubble: 0.25 }, { style: 'short', volume: 0.7 }, { brows: { thickness: 1.35, lift: -0.001 } }).shirt({ sleeves: 'rolled', loose: 1.05 }).trousers({ wide: 1.15 }).feet('chappal'),
    colour: (rng) => { const p = base(rng, rng.chance(0.4) ? GREYING : HAIR); colours.shirt(rng, p); return p; },
  },
  man_tee: {
    label: 'young man with a rucksack', rig: 'man', age: 24, male: true, parts: ['visitor', 'resident', 'traveller'], manner: 'plain', weight: 6,
    build: { girth: 0.94, limbs: 0.95 }, face: { jaw: 0.93, long: 1.05, cheeks: -0.3, nose: 0.96, bridge: 1.15, brow: 0.7, lips: 1.12, width: 0.95, eyes: 1.05 },
    dress: (d) => d.face({ stubble: 0.45 }, { style: 'swept' }).shirt({ collar: 'round', length: -0.09 }).trousers({ wide: 0.85, crease: 0.007 }).feet('shoes').carry('backpack'),
    colour: (rng) => { const p = base(rng, HAIR); colours.tee(rng, p); p[SLOT.FOOTWEAR] = pick(rng, [0xc8c8c4, 0x26262a, 0x5c5f63]); return p; },
  },
  man_polo: {
    label: 'man in a polo shirt with a shopping bag', rig: 'man', age: 41, male: true, parts: ['visitor', 'pilgrim', 'resident', 'traveller'], manner: 'bag', weight: 5,
    build: { girth: 1.16, belly: 0.055, limbs: 1.06 }, face: { jaw: 1.14, width: 1.09, long: 0.94, cheeks: 1.1, nose: 0.94, noseWidth: 1.12, brow: 0.6, lips: 1.08, eyes: 0.95, forehead: 0.0065 },
    dress: (d) => d.face({ stubble: 0.1 }, { style: 'crew' }, { spectacles: true, brows: 0.85 }).shirt({ collar: 'polo', length: -0.11 }).trousers({ wide: 1.1 }).feet('band').carry('bag', { side: 'r' }),
    colour: (rng) => { const p = base(rng, HAIR); colours.tee(rng, p); p[SLOT.LOWER] = pick(rng, TROUSERS); return p; },
  },
  man_cap: {
    label: 'young man in a cap', rig: 'man', age: 21, male: true, parts: ['resident', 'visitor', 'driver'], manner: 'plain', weight: 4,
    build: { girth: 0.9, limbs: 0.9 }, face: { jaw: 0.9, long: 1.07, cheeks: -0.5, square: -0.5, nose: 1.06, brow: 0.8, lips: 1.12, width: 0.93, chin: 0.003 },
    dress: (d) => d.face({ stubble: 0.1 }, { style: 'short', volume: 0.35 }).cap().shirt({ collar: 'round', length: -0.1, loose: 1.05 }).trousers({ wide: 0.95 }).feet('slides'),
    colour: (rng) => { const p = base(rng, HAIR); colours.tee(rng, p); p[SLOT.DRAPE] = pick(rng, [0x26395a, 0x232326, 0x6c2a27, 0xc8c4ba]); return p; },
  },
  man_kurta: {
    label: 'man in kurta and pyjama', rig: 'man', age: 50, male: true, parts: ['pilgrim', 'visitor', 'resident'], manner: 'plain', weight: 6,
    build: { girth: 1.04, belly: 0.02 }, face: { jaw: 1.0, long: 1.05, aged: 0.35, brow: 1.05, nose: 1.12, hook: 0.9, width: 0.99, lips: 0.88 },
    dress: (d) => d.face({ stubble: 0.6 }, { style: 'side', volume: 0.85 }, { spectacles: true, moustache: 0.8 }).tunic({ hem: 0.31, neck: 'band' }).trousers({ hem: 0.04, wide: 1.45, under: true }).feet('band'),
    colour: (rng) => { const p = base(rng, rng.chance(0.6) ? GREYING : HAIR); colours.kurta(rng, p); return p; },
  },
  man_lungi: {
    label: 'man in shirt and lungi with a gamucha', rig: 'man', age: 47, male: true, parts: ['resident', 'vendor'], manner: 'plain', weight: 5,
    build: { girth: 0.95, limbs: 0.97 }, face: { jaw: 0.96, aged: 0.45, cheeks: -0.4, noseWidth: 1.15, nose: 1.0, bridge: 0.85, brow: 1.25, lips: 1.0, forehead: 0.008 },
    dress: (d) => d.face({ stubble: 0.7 }, { style: 'short', volume: 0.75 }, { moustache: 1.35, brows: 1.2 }).shirt({ length: 0.0 }).lungi().shoulderCloth({ side: 'r' }).feet('chappal'),
    colour: (rng) => { const p = base(rng, rng.chance(0.5) ? GREYING : HAIR); colours.lungi(rng, p); return p; },
  },
  rickshaw_man: {
    label: 'cycle-rickshaw puller', rig: 'man', age: 45, male: true, parts: ['puller', 'vendor', 'resident'], manner: 'plain', weight: 2,
    build: { girth: 0.92, limbs: 1.0 }, face: { jaw: 0.94, long: 1.04, aged: 0.6, cheeks: -0.8, nose: 1.05, hook: 0.5, brow: 1.3, lips: 0.92, width: 0.96 },
    dress: (d) => d.face({ stubble: 0.8 }, { style: 'short', volume: 0.8 }).headCloth().shirt({ length: -0.12 }).trousers({ hem: 0.19, wide: 1.15, fold: 0.005 }).feet('chappal'),
    colour: (rng) => { const p = base(rng, GREYING); colours.lungi(rng, p); p[SLOT.LOWER] = pick(rng, [0x4d4a45, 0x5f5a50, 0x3a3d44, 0x6d6353]); return p; },
  },
  driver_man: {
    label: 'auto-rickshaw driver', rig: 'man', age: 39, male: true, parts: ['driver', 'resident'], manner: 'plain', weight: 3,
    build: { girth: 1.05, belly: 0.025 }, face: { jaw: 1.07, width: 1.02, long: 0.98, square: 0.6, cheeks: 0.3, nose: 0.92, noseWidth: 1.18, brow: 1.0, lips: 1.18 },
    dress: (d) => d.face({ stubble: 0.6 }, { style: 'curly' }, { moustache: 1.15 }).shirt({ loose: 1.05 }).trousers({ wide: 1.05 }).neckCloth({ style: 'gamucha', end: 0.48 }).feet('chappal'),
    colour: (rng) => { const p = base(rng, HAIR); colours.lungi(rng, p); p[SLOT.UPPER] = pick(rng, [0x8f9595, 0xb0a283, 0x9faab4, 0xcfcabe, 0x868174]); p[SLOT.LOWER] = pick(rng, TROUSERS); return p; },
  },
  guard: {
    label: 'guard in plain khaki', rig: 'man', age: 38, male: true, parts: ['guard'], manner: 'plain', weight: 1,
    build: { girth: 1.06, belly: 0.018, limbs: 1.03 }, face: { jaw: 1.06, width: 1.0, long: 1.02, square: 0.3, nose: 1.03, noseWidth: 1.06, brow: 0.9, lips: 0.96 },
    dress: (d) => d.face({ stubble: 0.15 }, { style: 'short', volume: 0.4 }, { moustache: 1.2 }).cap().shirt({ length: -0.05, loose: 0.98 }).trousers({ crease: 0.004 }).feet('shoes'),
    colour: (rng) => {
      const p = base(rng, HAIR);
      p[SLOT.UPPER] = pick(rng, [0xa08a5e, 0x9a845a]);
      p[SLOT.LOWER] = p[SLOT.ACCENT] = pick(rng, [0x8f7b52, 0x86734d]);
      p[SLOT.DRAPE] = 0x4a3f2a;
      p[SLOT.FOOTWEAR] = 0x3a261a;
      return p;
    },
  },
  elder_dhoti: {
    label: 'old man in kurta and dhoti with a stick', rig: 'elder_man', age: 74, male: true, parts: ['elder', 'pilgrim', 'resident'], manner: 'stick', weight: 3,
    build: { girth: 0.93, limbs: 0.9 }, face: { aged: 1, long: 1.04, jaw: 0.95, cheeks: -0.3, hook: 0.7, nose: 1.1, lips: 0.72, eyes: 0.94, bare: true },
    dress: (d) => d.face({}, { style: 'wreath' }, { moustache: 1.2 }).tunic({ hem: 0.375, neck: 'band', sleeves: 0.92, flare: 1.25 }).dhoti().neckCloth({ style: 'gamucha' }).feet('chappal').carry('stick'),
    colour: (rng) => { const p = base(rng, GREY); colours.kurta(rng, p); return p; },
  },
  elder_shirt: {
    label: 'old man in shirt and trousers', rig: 'elder_man', age: 68, male: true, parts: ['elder', 'resident', 'pilgrim', 'visitor', 'traveller'], manner: 'plain', weight: 3,
    build: { girth: 1.02, belly: 0.03, limbs: 0.92 }, face: { aged: 0.85, jaw: 1.05, cheeks: 0.3, lips: 0.8, eyes: 0.96, width: 1.04, long: 0.98, nose: 1.06, noseWidth: 1.12, bare: true },
    dress: (d) => d.face({}, { style: 'receding' }, { beard: 0.004, moustache: 0.9, spectacles: true }).shirt({ loose: 1.08 }).trousers({ wide: 1.25 }).feet('band'),
    colour: (rng) => { const p = base(rng, GREY); colours.shirt(rng, p); return p; },
  },
  woman_sari: {
    label: 'woman in a sari', rig: 'woman', age: 37, male: false, parts: ['resident', 'visitor', 'pilgrim', 'vendor'], manner: 'plain', weight: 13,
    build: { girth: 1 }, face: { ...WOMAN, cheeks: 0.3 },
    dress: (d) => d.face(LIPS, { style: 'tied' }, { brows: 0.7, ears: STUD, bun: {}, bindi: true }).sari().feet('chappal'),
    colour: (rng) => { const p = base(rng, HAIR); colours.sari(rng, p); return p; },
  },
  woman_sari_bag: {
    label: 'woman in a sari with a shopping bag', rig: 'woman', age: 46, male: false, parts: ['resident', 'pilgrim', 'visitor', 'traveller'], manner: 'bag', weight: 7,
    build: { girth: 1.13, belly: 0.03, limbs: 1.08 }, face: { ...WOMAN, width: 1.06, jaw: 1.05, long: 0.95, cheeks: 0.9, nose: 0.9, noseWidth: 1.08, eyes: 1.0, aged: 0.25 },
    dress: (d) => d.face(LIPS, { style: 'tied side' }, { brows: { thickness: 0.85, lift: 0.0012 }, ears: STUD, bun: { radius: 0.037, y: -0.012 }, bindi: { radius: 0.0048 } }).sari({ pleats: 5, border: 0.036, sleeve: 0.72 }).feet('chappal').carry('bag', { side: 'r', slot: SLOT.FIXED }),
    colour: (rng) => { const p = base(rng, rng.chance(0.3) ? GREYING : HAIR); colours.sari(rng, p); return p; },
  },
  woman_kameez: {
    label: 'woman in salwar kameez with a dupatta', rig: 'woman', age: 29, male: false, parts: ['resident', 'visitor', 'pilgrim', 'traveller'], manner: 'plain', weight: 7,
    build: { girth: 0.96, limbs: 0.96 }, face: { ...WOMAN, jaw: 0.9, long: 1.05, cheeks: -0.2, nose: 0.95, bridge: 1.2, noseWidth: 0.86, lips: 1.22, eyes: 1.08 },
    dress: (d) => d.face(LIPS, { style: 'tied side' }, { brows: 0.8, ears: STUD, braid: {} }).tunic({ hem: 0.3, neck: 'round', fitted: 0.8, sleeves: 0.62, border: 0.03, flare: 1.2 }).trousers({ hem: 0.045, wide: 1.6, under: true }).neckCloth({ style: 'dupatta' }).feet('chappal'),
    colour: (rng) => { const p = base(rng, HAIR); colours.suit(rng, p); return p; },
  },
  woman_kurti: {
    label: 'young woman in a kurti with a shoulder bag', rig: 'woman', age: 22, male: false, parts: ['visitor', 'resident', 'traveller'], manner: 'strap', weight: 5,
    build: { girth: 0.93, limbs: 0.92 }, face: { ...WOMAN, jaw: 0.85, width: 0.95, long: 0.97, square: -0.6, nose: 0.8, lips: 1.1, eyes: 1.09 },
    dress: (d) => d.face(LIPS, { style: 'tied back' }, { brows: { thickness: 0.8, lift: 0.0015 }, ears: STUD, braid: { length: 0.24, radius: 0.02, y: 0.03 } }).tunic({ hem: 0.4, neck: 'round', fitted: 0.6, sleeves: 0.5, flare: 1.0 }).trousers({ hem: 0.05, tight: true, under: true }).feet('band').carry('shoulder bag', { side: 'l', slot: SLOT.DRAPE }),
    colour: (rng) => { const p = base(rng, HAIR); colours.suit(rng, p); p[SLOT.LOWER] = pick(rng, JEANS); p[SLOT.DRAPE] = pick(rng, BAGS); return p; },
  },
  woman_sari_veil: {
    label: 'woman with the end of her sari over her head', rig: 'woman', age: 41, male: false, parts: ['pilgrim', 'resident', 'visitor'], manner: 'plain', weight: 3.5,
    build: { girth: 1.05, belly: 0.012 }, face: { ...WOMAN, width: 1.02, jaw: 0.98, long: 1.0, cheeks: 0.5, nose: 0.92, noseWidth: 1.0, lips: 1.12, aged: 0.15 },
    dress: (d) => d.face(LIPS, { style: 'tied' }, { brows: 0.75, ears: STUD, bun: {}, bindi: { radius: 0.0042 } }).sari({ cover: true, pleats: 6, border: 0.044 }).feet('chappal'),
    colour: (rng) => { const p = base(rng, HAIR); colours.sari(rng, p); return p; },
  },
  elder_sari: {
    label: 'old woman with her head covered by her sari', rig: 'elder_woman', age: 70, male: false, parts: ['elder', 'pilgrim', 'resident', 'traveller'], manner: 'plain', weight: 4,
    build: { girth: 0.97, limbs: 0.92 }, face: { ...WOMAN, aged: 1, long: 1.02, nose: 1.0, hook: 0.5, lips: 0.88, eyes: 0.92, brow: 0.2 },
    dress: (d) => d.face({ lipTint: [0.86, 0.66, 0.63] }, { style: 'tied' }, { brows: 0.6, bun: {} }).sari({ cover: true, pleats: 5, border: 0.034 }).feet('chappal'),
    colour: (rng) => { const p = base(rng, GREY); colours.sari(rng, p, rng.chance(0.75) ? PALE_SARIS : SARIS); return p; },
  },
  carrier_sari: {
    label: 'woman carrying a basket on her head', rig: 'woman', age: 42, male: false, parts: ['vendor'], manner: 'load', weight: 1.5,
    build: { girth: 0.97 }, face: { ...WOMAN, width: 1.0, jaw: 0.97, square: 0.4, cheeks: -0.5, nose: 0.9, noseWidth: 1.08, lips: 1.25, aged: 0.35 },
    dress: (d) => d.face(LIPS, { style: 'tied' }, { brows: 0.7, bun: { y: -0.02 } }).sari({ hem: 0.05, pleats: 4, border: 0.03 }).feet('barefoot').carry('head load'),
    colour: (rng) => { const p = base(rng, HAIR); colours.sari(rng, p); return p; },
  },
  boy: {
    label: 'boy in T-shirt and shorts', rig: 'child', age: 10, male: true, parts: ['child'], manner: 'plain', weight: 3,
    build: {}, face: { scale: 0.94, young: 0.75, nose: 0.7, brow: 0, eyes: 1.14, jaw: 0.93 },
    dress: (d) => d.face({}, { style: 'boy' }, { brows: 0.75 }).shirt({ collar: 'round', length: -0.1 }).trousers({ hem: 0.27, wide: 1.5, seat: 0.008 }).feet('chappal'),
    colour: (rng) => { const p = base(rng, HAIR); colours.tee(rng, p); p[SLOT.LOWER] = pick(rng, [0x35445c, 0x6d6353, 0x3a3d44, 0x4e6048]); return p; },
  },
  girl: {
    label: 'girl in kurti and leggings', rig: 'child', age: 9, male: false, parts: ['child'], manner: 'plain', weight: 3,
    build: { girth: 0.97 }, face: { scale: 0.93, young: 0.8, nose: 0.66, brow: 0, eyes: 1.16, jaw: 0.92, lips: 1.05 },
    dress: (d) => d.face(LIPS, { style: 'tied' }, { brows: 0.65, braid: { length: 0.22, radius: 0.0145 } }).tunic({ hem: 0.36, neck: 'round', fitted: 0.3, sleeves: 0.4, border: 0.022, flare: 1.7, slit: false }).trousers({ hem: 0.05, tight: true, under: true }).feet('band'),
    colour: (rng) => { const p = base(rng, HAIR); colours.frock(rng, p); return p; },
  },
  small_boy: {
    label: 'small boy in shirt and shorts', rig: 'small_child', age: 6, male: true, parts: ['child'], manner: 'plain', weight: 2,
    build: {}, face: { scale: 0.92, young: 0.95, nose: 0.62, brow: 0, eyes: 1.2, jaw: 0.94, width: 1.01 },
    dress: (d) => d.face({}, { style: 'boy' }, { brows: 0.65 }).shirt({ length: -0.12 }).trousers({ hem: 0.25, wide: 1.6, seat: 0.008 }).feet('band'),
    colour: (rng) => { const p = base(rng, HAIR); colours.shirt(rng, p, [0x35445c, 0x6d6353, 0x3a3d44]); return p; },
  },
  small_girl: {
    label: 'small girl in a frock', rig: 'small_child', age: 6, male: false, parts: ['child'], manner: 'plain', weight: 2,
    build: {}, face: { scale: 0.915, young: 1, nose: 0.62, brow: 0, eyes: 1.2, jaw: 0.92, width: 1.01 },
    dress: (d) => {
      d.face(LIPS, { style: 'bob' }, { brows: 0.65 }).tunic({ hem: 0.27, neck: 'round', fitted: 0.1, sleeves: 0.26, border: 0.02, flare: 2.6, slit: false });
      d.legsFrom = 0.42 * d.form.body.stature;
      d.feet('band');
    },
    colour: (rng) => { const p = base(rng, HAIR); colours.frock(rng, p); return p; },
  },
};

/** Names of the people. */
export const PEOPLE = Object.freeze(Object.keys(WARDROBE));
/**
 * Names of everything that is drawn as a figure; their index is the `character` number of the crowd. People come first, then
 * what they carry or have beside them (things.js).
 */
export const CHARACTERS = Object.freeze([...PEOPLE, ...THINGS]);

/** What the crowd and the renderer need to know about a character without building it. @type {Readonly<Record<string, Character>>} */
export const CAST = Object.freeze(Object.fromEntries([
  ...PEOPLE.map((name) => {
    const { label, rig, age, male, parts, manner, weight } = WARDROBE[name];
    return [name, Object.freeze({ name, label, kind: 'person', rig, age, male, parts: Object.freeze(parts), manner, weight, wrapped: /sari|lungi/.test(name) })];
  }),
  ...THINGS.map((name) => [name, Object.freeze({ name, label: thingLabel(name), kind: 'thing', rig: null, parts: Object.freeze([]), manner: null, weight: 0, wrapped: false })]),
]));

/** Colours of one person: SLOT_COUNT values 0xRRGGBB. */
export function paletteOf(name, seed) {
  return WARDROBE[name]?.colour(new Rng('people/palette', name, seed)) ?? thingColours(name, seed);
}

const dressed = new Map();
/** The detailed figure, 9,000 to 12,000 triangles; everything else is derived from it. */
export function dress(name) {
  let d = dressed.get(name);
  if (!d) {
    const entry = WARDROBE[name];
    if (!entry) throw new Error(`cast: no character "${name}"`);
    const dresser = new Dresser(name, entry);
    entry.dress(dresser);
    d = { parts: dresser.mb.build(), props: dresser.props.build(), form: dresser.form, head: dresser.head, plan: dresser.plan };
    dressed.set(name, d);
  }
  return d;
}

const count = (parts) => parts.reduce((s, p) => s + p.indices.length / 3, 0);
const strip = (parts) => parts.map(({ regions, charts, turns, ...part }) => part);

/** Put parts of the same material together. */
function merge(parts) {
  const by = new Map();
  for (const part of parts) by.set(part.material, [...(by.get(part.material) ?? []), part]);
  return [...by.values()].map((list) => {
    if (list.length === 1) return list[0];
    const out = { material: list[0].material };
    for (const key of ['positions', 'normals', 'uvs', 'tints', 'skinIndices', 'skinWeights', 'slots']) {
      out[key] = new list[0][key].constructor(list.reduce((s, p) => s + p[key].length, 0));
      let at = 0;
      for (const p of list) {
        out[key].set(p[key], at);
        at += p[key].length;
      }
    }
    out.indices = new Uint32Array(list.reduce((s, p) => s + p.indices.length, 0));
    let at = 0;
    let base0 = 0;
    for (const p of list) {
      p.indices.forEach((v, i) => (out.indices[at + i] = v + base0));
      at += p.indices.length;
      base0 += p.positions.length / 3;
    }
    return out;
  });
}

/** Where detail matters: eyes and mouth most, then the rest of the head, hands; little on what is hidden. */
const OF_ARM = new Set(['upperarm_l', 'forearm_l', 'upperarm_r', 'forearm_r'].map((name) => JOINT[name]));
/** On the seam between sleeve and bodice, see shoulder.js: it belongs to a sleeve and does not move with the arm. */
function onSeam(part, v) {
  if (part.slots[v] === SLOT.SKIN) return false;
  let arm = 0;
  for (let k = v * 4; k < v * 4 + 4; k++) if (OF_ARM.has(part.skinIndices[k])) arm += part.skinWeights[k];
  return arm < 8;
}

function importanceFor({ form, head }) {
  const s = head.shape.scale;
  const [, hy, hz] = head.origin;
  return (part, v) => {
    const [x, y, z] = part.positions.subarray(v * 3, v * 3 + 3);
    const region = part.regions[v];
    if (region === REGION.TRIFLE) return Infinity; // bands at the neck
    if (region === REGION.HEAD) {
      const face = (z - hz) / s > 0.045 && y - hy < 0.075 * s && y - hy > -0.075 * s;
      if (Math.abs(x) / s > 0.064 && Math.abs(y - hy - 0.004 * s) < 0.036 * s && Math.abs(z - hz + 0.01 * s) < 0.03 * s) return 15; // ears
      if (!face) return 7;
      const fx = Math.abs(x) / s;
      const fy = (y - hy) / s;
      // Eyes, the dot on the forehead and the tufts of the eyebrows are made of as little as they can be.
      const slot = part.slots[v];
      if (slot === SLOT.FIXED && ((Math.abs(fy - 0.0275) < 0.0075 && (z - hz) / s < 0.0785) || (fx < 0.006 && fy > 0.045))) return Infinity;
      if (slot === SLOT.HAIR && fy > 0.039 && fy < 0.0535) return Infinity;
      if (slot === SLOT.HAIR && fx < 0.032 && fy > -0.036 && fy < -0.017) return Infinity; // moustache
      if (slot === SLOT.SKIN && fx < 0.053 && fy > 0.0435 && fy < 0.0555) return Infinity; // the dark skin under the eyebrows ends here
      if (slot === SLOT.HAIR && face && fy < -0.03) return 400; // edge of a beard
      const eye = Math.exp(-(((fx - 0.031) / 0.02) ** 2) - ((fy - 0.026) / 0.018) ** 2);
      const mouth = Math.exp(-((fx / 0.036) ** 4) - ((fy + 0.032) / 0.017) ** 2);
      return 80 + 220 * eye + 160 * mouth;
    }
    if (region === REGION.ARM_L || region === REGION.ARM_R) return y < form.body.hip + 0.04 ? 9 : onSeam(part, v) ? 70 : 2.5;
    if (region === REGION.TRUNK && part.slots[v] === SLOT.FIXED) return Infinity; // buttons
    // The button strip carries them.
    if (region === REGION.TRUNK && Math.abs(x) < 0.02 * form.k && z > 0.04 && y > form.y(-0.2)) return 6;
    // Hanging cloth is bent by the legs although it is nearly flat here.
    if (part.skinIndices[v * 4] >= BODY_JOINTS) return 3.5;
    return 1;
  };
}

/** The coarse levels are one draw call: colours of untinted materials go into the tint. */
function asCloth(part) {
  const { color, tintable } = MATERIAL_KEYS[part.material];
  const tints = part.tints.slice();
  if (!tintable) for (let i = 0; i < tints.length; i++) if (i % 4 < 3) tints[i] *= ((color >> (16 - 8 * (i % 4))) & 255) / 255;
  return { ...part, tints, material: MATERIAL.cloth };
}

/** From 34 m on straps, handles and pockets are narrower than a pixel, and whoever carries a bag needs the triangles for his legs. */
const withoutTrifles = (parts) => parts.map((p) => ({ ...p, indices: p.indices.filter((_, i) => p.regions[p.indices[i - (i % 3)]] !== REGION.TRIFLE) })).filter((p) => p.indices.length);
const HANDS = new Set(['hand_l', 'fingers_l', 'hand_r', 'fingers_r'].map((name) => JOINT[name]));
const ARMS = new Set(['clavicle_l', 'upperarm_l', 'forearm_l', 'clavicle_r', 'upperarm_r', 'forearm_r'].map((name) => JOINT[name]));
const built = new Map();
/**
 * Mesh of a character in the bind pose.
 * @param {string} name one of CHARACTERS
 * @param {{lod?: 0 | 1 | 2 | 3}} [o]
 * @returns {import('./skinned_mesh.js').SkinnedPart[]}
 */
export function buildCharacter(name, { lod = 0 } = {}) {
  const key = `${name} ${lod}`;
  let parts = built.get(key);
  if (!parts && CAST[name]?.kind === 'thing') {
    parts = merge(lod ? buildThing(name, lod).map(asCloth) : buildThing(name, lod));
    built.set(key, parts);
  }
  if (!parts) {
    const figure = dress(name);
    const target = TRIANGLES[lod];
    if (lod === 0) {
      const props = simplify(figure.props, Math.min(count(figure.props), 520));
      parts = merge([...simplify(figure.parts, target - count(props), { importance: importanceFor(figure) }), ...props]);
    } else {
      const props = simplify(lod > 1 ? withoutTrifles(figure.props) : figure.props, [150, 34, 12][lod - 1]).map(asCloth);
      const neck = figure.form.y(1);
      const coarse = coarseFigure(figure.parts, figure.form, figure.head, figure.plan, lod);
      // The top of the head stays where it is, or people shrink when they walk away; and so do the hands, or whoever has a rucksack
      // that needs triangles loses his forearms.
      const top = Math.max(...coarse.map(({ positions }) => positions.reduce((m, y, i) => (i % 3 === 1 && y > m ? y : m), 0))) - 1e-4;
      const importance = (part, v) => {
        const y = part.positions[v * 3 + 1];
        if (y > top) return Infinity;
        if (HANDS.has(part.skinIndices[v * 4])) return lod === 3 ? Infinity : 8;
        if (lod === 3 && ARMS.has(part.skinIndices[v * 4])) return 30;
        return lod === 3 && y > neck ? 5 : 1;
      };
      parts = merge([...simplify(coarse, target - count(props), { importance }), ...props]);
    }
    parts = strip(parts);
    built.set(key, parts);
  }
  return parts;
}
