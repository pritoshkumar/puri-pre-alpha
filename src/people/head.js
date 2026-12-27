// Head: face with brow, eye sockets, eyeballs, nose, lips, cheeks and jaw, ears, hair, eyebrows, beard, spectacles.
//
// Built in the frame of the head joint (between the ears, y up, z forward), in metres for an adult man, then scaled. The
// face is a height field over a grid whose rows and columns run along the features (lid edges, lip borders, wings of the
// nose, jaw line), so that few vertices carry them. Faces are generated from a handful of proportions; none is a likeness.

import { JOINT } from './skeleton.js';
import { DEG, clamp, lerp, openCurve, smoothstep, vadd, vcross, vlerp, vmad, vnorm, vscale, vsub } from './mathx.js';
import { MATERIAL, SKIN, SLOT } from './skinned_mesh.js';

/**
 * @typedef {object} FaceShape proportions, 1 or 0 = average adult man
 * @property {number} [scale]    overall size
 * @property {number} [width]    breadth of the face
 * @property {number} [jaw]      breadth of the jaw
 * @property {number} [chin]     prominence of the chin, metres
 * @property {number} [nose]     projection of the nose
 * @property {number} [noseWidth]
 * @property {number} [bridge]   height of the bridge of the nose
 * @property {number} [lips]     fullness
 * @property {number} [eyes]     size of the eye opening
 * @property {number} [brow]     prominence of the brow ridge
 * @property {number} [long]     length of the face below the eyes
 * @property {number} [cheeks]   -1 hollow .. 1 full
 * @property {number} [square]   -1 pointed .. 1 square chin
 * @property {number} [hook]     0 .. 1: hump on the bridge of the nose
 * @property {number} [forehead] metres by which the hairline lies further back
 * @property {number} [young]    0 adult .. 1 small child: shorter lower face, rounder cheeks
 * @property {number} [aged]     0 .. 1: hollow cheeks and temples, deeper sockets, folds
 * @property {boolean} [bare]    the forehead goes on into a bald head
 */
const AVERAGE = { scale: 1, width: 1, jaw: 1, chin: 0, nose: 1, noseWidth: 1, bridge: 1, lips: 1, eyes: 1, brow: 1, long: 1, cheeks: 0, square: 0, hook: 0, forehead: 0, young: 0, aged: 0, bare: false };

/** Columns: distance from the middle of the face at eye level. The last two lie behind the ear. */
const COLUMNS = [0, 0.0045, 0.009, 0.016, 0.0205, 0.026, 0.0315, 0.037, 0.042, 0.0465, 0.0525, 0.0585, 0.064, 0.0685, 0.0705];
const EYE_FROM = 3;
const EYE_TO = 9;

/** Rows: [y, z in the middle (nose and lips excluded), half breadth at the ears, y at the ears, pointedness, name] */
const ROWS = [
  [-0.0765, 0.05, 0.043, -0.05, 2, 'throat'],
  [-0.0772, 0.076, 0.0505, -0.0455, 1.75, 'menton'],
  [-0.0665, 0.0868, 0.053, -0.0405, 1.8, 'chin'],
  [-0.0545, 0.0838, 0.0555, -0.035, 2, 'under lip'],
  [-0.0465, 0.0843, 0.0575, -0.031, 2.15, 'lower border'],
  [-0.0418, 0.0845, 0.0585, -0.028, 2.2, 'lower lip'],
  [-0.0373, 0.0848, 0.0595, -0.025, 2.25, 'mouth'],
  [-0.0335, 0.085, 0.0605, -0.022, 2.25, 'upper lip'],
  [-0.0275, 0.0853, 0.0615, -0.018, 2.25, 'upper border'],
  [-0.0178, 0.0857, 0.063, -0.0115, 2.25, 'under nose'],
  [-0.0125, 0.0858, 0.0638, -0.0075, 2.25, 'nostrils'],
  [-0.0045, 0.086, 0.065, -0.002, 2.25, 'tip'],
  [0.0035, 0.086, 0.0665, 0.0045, 2.25, 'lower ridge'],
  [0.0115, 0.0858, 0.068, 0.0115, 2.3, 'ridge'],
  [0.0185, 0.0855, 0.069, 0.0185, 2.3, 'socket'],
  [0.0275, 0.0855, 0.0697, 0.025, 2.3, 'lower lid'],
  [0.0275, 0.0855, 0.07, 0.03, 2.3, 'upper lid'],
  [0.0375, 0.0862, 0.0703, 0.0375, 2.35, 'crease'],
  [0.0468, 0.0885, 0.0706, 0.0465, 2.4, 'brow'],
  [0.0522, 0.0893, 0.0708, 0.0518, 2.42, 'above the brow'],
  [0.0605, 0.0894, 0.0711, 0.0595, 2.45, 'low forehead'],
  [0.0745, 0.0875, 0.0715, 0.073, 2.4, 'forehead'],
  [0.0905, 0.0795, 0.0705, 0.088, 2.3, 'high forehead'],
  [0.104, 0.067, 0.067, 0.1, 2.2, 'under the hair'],
];
const ROW = Object.fromEntries(ROWS.map((r, i) => [r[5], i]));

const LID = { upper: [-0.0014, 0.0021, 0.0036, 0.0041, 0.0039, 0.0028, 0.0004], lower: [-0.0014, -0.0029, -0.0039, -0.0042, -0.0038, -0.0024, 0.0004] };
const EYE = { x: 0.0315, y: 0.0275, z: 0.0652 };

const noseHeight = openCurve([[-0.0205, 0], [-0.0178, 0.0022], [-0.0125, 0.0155], [-0.0045, 0.0205], [0.0035, 0.0172], [0.0115, 0.0132], [0.0185, 0.0092], [0.0275, 0.0052], [0.0375, 0.0016], [0.045, 0]]);
const noseHalf = openCurve([[-0.0178, 0.0115], [-0.0125, 0.0165], [-0.0045, 0.0172], [0.0035, 0.0145], [0.0115, 0.0125], [0.0185, 0.0112], [0.0275, 0.0095], [0.0375, 0.0085]]);
const noseShape = openCurve([[0, 1], [0.26, 0.95], [0.52, 0.72], [0.78, 0.47], [0.98, 0.3], [1.16, 0]]);
const lipShape = { 'lower border': 0.0012, 'lower lip': 0.0044, mouth: -0.0003, 'upper lip': 0.0048, 'upper border': 0.0026 };

/** Rows of the lips: how much of the colour of lips they have, and how dark they are. The lower one catches the light. */
const LIPS = { 'lower border': [0.35, 0.95], 'lower lip': [1, 1], mouth: [1, 0.36], 'upper lip': [1, 0.8], 'upper border': [0.3, 0.85] };

/** Skull under the hair: a slightly boxy egg about C. */
const C = [0, 0.043, -0.003];
const SKULL = { x: 0.0702, up: 0.0965, down: 0.103, front: 0.0915, back: 0.0935, power: 2.3 };
function skull(dir, off = 0) {
  const [x, y, z] = vnorm(dir);
  const n = SKULL.power;
  const r = (Math.abs(x / SKULL.x) ** n + Math.abs(y / (y > 0 ? SKULL.up : SKULL.down)) ** n + Math.abs(z / (z > 0 ? SKULL.front : SKULL.back)) ** n) ** (-1 / n);
  return vmad(C, [x, y, z], r + off);
}

export class Head {
  /** @param {import('./form.js').Form} form @param {FaceShape} shape */
  constructor(form, shape = {}) {
    this.form = form;
    this.shape = { ...AVERAGE, ...shape };
    this.origin = form.body.head;
    this.weights = [[JOINT.head, 1]];
    this.grid = this.#grid();
  }

  /** From head space to bind space. */
  out(p) {
    const s = this.shape.scale;
    return [this.origin[0] + p[0] * s, this.origin[1] + p[1] * s, this.origin[2] + p[2] * s];
  }

  /** Height of a feature of the average face in this face: a child's is short below the eyes, and grown-ups differ. */
  level(y) {
    return y < 0.02 ? 0.02 + (y - 0.02) * (1 - 0.21 * this.shape.young) * this.shape.long : y;
  }

  /** One side of the face: grid[row][column] in head space, x >= 0. */
  #grid() {
    const { width, jaw, chin, nose, noseWidth, bridge, lips, eyes, brow, cheeks, square, hook, young, aged } = this.shape;
    const grid = ROWS.map(([y0, zf0, w0, yEar, p0, name], r) => {
      const lower = smoothstep(0.0, -0.06, y0);
      const p = p0 + 0.45 * square * lower;
      const w = w0 * width * lerp(1, jaw * (1 + 0.03 * young), smoothstep(-0.005, -0.045, y0));
      const zf = zf0 - 0.004 * young * lower;
      const zs = -0.002;
      return COLUMNS.map((x0, c) => {
        const behind = c - (COLUMNS.length - 2);
        const rel = x0 / 0.0705;
        let x = x0 * lerp(1, w / 0.0705, smoothstep(0.15, 1, rel));
        let y = lerp(y0, yEar, smoothstep(0.08, 1, rel) ** 0.95);
        // Curve of the section, seen from above.
        const q = clamp(x / w, 0, 1);
        let z = zs + (zf - zs) * Math.sqrt(Math.max(0, 1 - q ** (p + 0.25 * young)));
        if (behind >= 0) {
          // Behind the ear towards the nape.
          z = behind === 0 ? -0.026 : -0.061;
          x = w * (behind === 0 ? 0.975 : 0.74);
          y = yEar + (y0 < 0 ? 0.003 : 0);
        }
        const onFace = behind < 0;
        const eyeRow = r === ROW['lower lid'] || r === ROW['upper lid'];
        if (onFace && eyeRow) {
          const lid = r === ROW['upper lid'] ? LID.upper : LID.lower;
          if (c >= EYE_FROM && c <= EYE_TO) y = EYE.y + lid[c - EYE_FROM] * eyes;
          else if (c < EYE_FROM) y = EYE.y + (r === ROW['upper lid'] ? 0.002 : -0.0035);
          else y = lerp(EYE.y + lid[6], y, smoothstep(0.0465, 0.066, x0)) + (r === ROW['upper lid'] ? 0.0008 : -0.0008);
        }
        if (onFace && r === ROW.crease && c >= EYE_FROM - 1 && c <= EYE_TO + 1) y += 0.0012 * Math.cos(((x - EYE.x) / 0.02) * 1.2) - 0.0006;
        if (onFace && r === ROW.brow) y += 0.0022 * Math.exp(-(((x - 0.036) / 0.014) ** 2)) - 0.001 * smoothstep(0.012, 0, x);

        if (onFace) {
          // Eye sockets: pull the surface back onto the lids.
          const dx = x - EYE.x;
          const dy = y - EYE.y;
          const lidZ = EYE.z + 0.0112 * Math.sqrt(Math.max(0, 1 - (dx / 0.0185) ** 2 - (dy / 0.0145) ** 2)) + 0.0012;
          const far = Math.hypot(dx / (dx < 0 ? 0.0235 : 0.027), dy / (dy > 0 ? 0.0178 : 0.0165));
          const inSocket = smoothstep(1.06, 0.56, far) * (1 + 0.06 * aged);
          z = lerp(z, Math.min(lidZ, z), Math.min(1, inSocket));
          // Brow ridge, cheekbone, hollow cheek and temple, chin.
          z += 0.0022 * brow * Math.exp(-(((y - 0.0475) / 0.0055) ** 2)) * smoothstep(0.052, 0.03, x) * smoothstep(0.0, 0.012, x + 0.004);
          const bone = Math.exp(-(((x - 0.047) / 0.013) ** 2) - ((y - 0.006) / 0.012) ** 2);
          z += 0.0022 * bone * (1 + 0.4 * aged);
          x += 0.0012 * bone;
          const hollow = Math.exp(-(((x - 0.043) / 0.013) ** 2) - ((y + 0.027) / 0.015) ** 2);
          z += hollow * (0.005 * young - 0.0045 * aged - 0.0008 + 0.0042 * cheeks);
          x += hollow * (0.0035 * young - 0.0025 * aged + 0.0032 * cheeks);
          z -= 0.003 * aged * Math.exp(-(((x - 0.054) / 0.01) ** 2) - ((y - 0.056) / 0.016) ** 2);
          const knob = Math.exp(-((x / 0.016) ** 2) - ((y + 0.0665) / 0.0085) ** 2);
          z += knob * (0.0022 + chin);
          // Fold from the wing of the nose to the corner of the mouth.
          const fold = Math.exp(-(((x - lerp(0.0255, 0.0195, clamp((y + 0.036) / 0.024, 0, 1))) / 0.0035) ** 2)) * smoothstep(-0.043, -0.034, y) * smoothstep(-0.006, -0.014, y);
          z -= fold * (0.0009 + 0.0016 * aged);
          // Lips.
          if (lipShape[name] !== undefined) {
            const half = 0.0258;
            const s = clamp(x / half, 0, 1);
            z += lipShape[name] * (name === 'mouth' ? 1 : lips) * Math.cos((s * Math.PI) / 2) ** 0.8;
            if (name === 'upper border') y -= 0.0014 * Math.exp(-((x / 0.0035) ** 2)) + 0.0075 * s ** 2.2 * smoothstep(1.6, 1, x / half);
            if (name === 'upper lip') y -= 0.0028 * s ** 2.4 * smoothstep(1.6, 1, x / half);
            if (name === 'lower border') y += 0.0068 * s ** 2.2 * smoothstep(1.6, 1, x / half);
            if (name === 'lower lip') y += 0.0034 * s ** 2.4 * smoothstep(1.6, 1, x / half);
            if (name === 'mouth') z -= 0.0016 * Math.exp(-(((x - half) / 0.0035) ** 2));
          }
          // Nose.
          const h = noseHeight(y);
          if (h > 0) {
            const half = noseHalf(y) * noseWidth;
            const small = 1 - 0.28 * young;
            // Columns gather at the wing of the nose, where the surface turns sharply.
            if (y < 0.012 && y > -0.019) {
              const wing = smoothstep(0.012, 0.0, y);
              if (c === 3) x = lerp(x, half * 0.98, wing * 0.8);
              if (c === 4) x = lerp(x, half * 1.17, wing * 0.8);
              if (c === 2) x = lerp(x, half * 0.6, wing * 0.8);
            }
            const hump = 0.0034 * hook * Math.exp(-(((y - 0.012) / 0.009) ** 2));
            z += (h * lerp(nose, nose * bridge, smoothstep(-0.004, 0.02, y)) + hump) * small * noseShape(x / half);
          }
        }
        return [x, this.level(y), z];
      });
    });
    if (this.shape.bare || this.shape.forehead > 0.005) {
      // No hair hides where the forehead ends: it becomes the skull.
      for (const [name, share] of [['forehead', 0.35], ['high forehead', 0.85], ['under the hair', 1]]) {
        const row = grid[ROW[name]];
        for (let c = 0; c < COLUMNS.length - 2; c++) row[c] = vlerp(row[c], skull(vsub(row[c], C)), share);
      }
    }
    // The side of the face has no features: even out what the rows leave there.
    for (let pass = 0; pass < 5; pass++) {
      const before = grid.map((row) => row.map((p) => p.slice()));
      for (let r = 2; r + 1 < grid.length; r++) {
        for (let c = 7; c < COLUMNS.length; c++) {
          const t = 0.5 * smoothstep(EYE_TO - 2, EYE_TO + 2, c);
          for (const d of [0, 2]) grid[r][c][d] = lerp(before[r][c][d], (before[r - 1][c][d] + before[r + 1][c][d]) / 2, t);
        }
      }
    }
    return grid;
  }

  /** Mirror half-face rows into whole rows from the character's right to left. */
  #full(rows, from = 0) {
    return rows.map((row) => {
      const half = from === 0 ? row : row.slice(from);
      return [...half.slice(from === 0 ? 1 : 0).reverse().map(([x, y, z]) => [-x, y, z]), ...half];
    });
  }

  /**
   * @param {object} o
   * @param {number} [o.stubble] 0..1
   * @param {number[]} [o.lipTint]
   * @param {number} [o.brows] how thick the eyebrows are: the skin is darker between the hairs @param {number} [o.moustache]
   * @param {string} [o.hair] style of the hair: towards it the skin gets darker, for there it grows thinly
   * @param {'dark' | 'white' | null} [o.beard] round a beard likewise
   */
  addFace(mb, { stubble = 0, lipTint = [0.86, 0.66, 0.62], brows = 1, moustache = 0, hair = 'bald', beard: kind = null } = {}) {
    const n = COLUMNS.length;
    const rows = this.#full(this.grid).map((row) => row.map((p) => this.out(p)));
    const { aged } = this.shape;
    const middle = n - 1;
    // Not where the forehead goes on into a bald scalp: that would have to darken with it.
    const line = HAIRLINES[hair] && !(hair === 'wreath' || hair === 'receding' || this.shape.forehead > 0.005) ? this.#hairline(hair).filter(([, y]) => y > 0.03) : null;
    /** 1 at the edge of the hair, 0 a finger's breadth away from it on the face. */
    const thin = ([x, y]) => (line ? smoothstep(0.012, 0.001, line.reduce((d, a, i) => (i ? Math.min(d, toSegment([Math.abs(x), y], line[i - 1], a)) : d), 1)) : 0);
    const colour = (r, k) => {
      const c = Math.abs(k - middle);
      const x = COLUMNS[Math.min(c, n - 1)];
      const name = ROWS[r][5];
      let tint = this.#complexion(x * Math.sign(k - middle || 1), ROWS[r][0]);
      const times = (t, share = 1) => (tint = tint.map((v, i) => v * lerp(1, t[i], share)));
      const lip = LIPS[name];
      if (lip) {
        const [amount, dark] = lip;
        const share = amount * (name === 'mouth' ? smoothstep(0.03, 0.024, x) : smoothstep(0.0265, 0.017, x));
        times(lipTint.map((v) => v * (name === 'lower lip' ? 1.08 - 0.16 * (x / 0.02) ** 2 : dark)), share);
      }
      const open = c >= EYE_FROM && c <= EYE_TO;
      if (name === 'crease' && open) times([0.86, 0.81, 0.8]);
      if (name === 'lower lid' && open) times([0.74, 0.65, 0.63]);
      if (name === 'upper lid' && open) times([0.36, 0.3, 0.29]); // the lashes, and the shadow of the lid
      if (name === 'brow' && x > 0.01 && x < 0.049) times([0.6, 0.55, 0.53], Math.min(1, 0.85 * brows));
      if (moustache && (name === 'upper border' || name === 'under nose') && x < 0.024) times([0.5, 0.46, 0.45], (name === 'under nose' ? 0.45 : 0.9) * Math.min(1, moustache));
      const beard = ['menton', 'chin', 'under lip', 'lower border', 'lower lip', 'mouth', 'upper lip', 'upper border'].includes(name) || (name === 'under nose' && x < 0.02) || (name === 'throat');
      const cheek = x > 0.03 && ['under nose', 'nostrils'].includes(name) && x > 0.045;
      const hairy = !(x <= 0.0212 && ['lower lip', 'mouth', 'upper lip'].includes(name));
      if (stubble > 0 && (beard || cheek) && hairy) times([1 - 0.26 * stubble, 1 - 0.22 * stubble, 1 - 0.17 * stubble]);
      if (kind && hairy) {
        const edge = smoothstep(-0.011, 0.002, this.#insideBeard(this.grid[r][c]));
        times(kind === 'white' ? [1.1, 1.16, 1.22] : [0.42, 0.4, 0.4], edge);
      }
      if (r >= ROW['above the brow']) times([0.7, 0.66, 0.64], thin(this.grid[r][c]));
      return tint.map((v) => Math.min(1, v * (SKIN - 0.02 * aged)));
    };
    const shade = (r, k) => {
      const c = Math.abs(k - middle);
      const name = ROWS[r][5];
      if (name === 'throat') return 0.45;
      if (name === 'menton') return c > 6 ? 0.62 : 0.72;
      if (name === 'nostrils' && c >= 1 && c <= 3) return 0.55;
      if (name === 'under nose' && c <= 4) return 0.78;
      if (name === 'under lip') return c < 4 ? 0.8 : 0.9;
      if (name === 'crease' && c >= EYE_FROM - 1 && c <= EYE_TO) return c < EYE_FROM + 2 ? 0.68 : 0.8;
      if (name === 'socket' && c >= EYE_FROM - 1 && c <= EYE_TO) return 0.86;
      if (name === 'lower lid' || name === 'upper lid') return c < EYE_FROM ? 0.7 : 0.8;
      if (c >= n - 2) return 0.6;
      if (r >= ROW['high forehead']) return this.shape.bare || this.shape.forehead > 0.005 ? 1 : 0.8;
      return 1;
    };
    mb.grid(rows, {
      material: MATERIAL.skin,
      slot: SLOT.SKIN,
      weights: this.weights,
      shade: colour,
      ao: shade,
      outside: (p) => vsub(p, vadd(this.origin, [0, 0.02, -0.01])),
      skip: (r, k) => {
        const c = Math.min(Math.abs(k - middle), Math.abs(k + 1 - middle));
        if (r === ROW['lower lid'] && c >= EYE_FROM && c < EYE_TO) return true;
        return c >= n - 3 && r >= ROW['low forehead']; // under the hair behind the ear
      },
    });
    this.#eyes(mb);
  }

  /**
   * Skin is never even: ruddier where the blood shows, darker round the eyes and the corners of the mouth, blotched a little.
   * @param {number} x sideways, on either side @param {number} y height on the average face @returns {number[]}
   */
  #complexion(x, y) {
    const { aged, young, jaw, long } = this.shape;
    const turn = 40 * jaw + 70 * long; // no two faces have the same blotches
    const at = (cx, cy, rx, ry) => Math.exp(-(((Math.abs(x) - cx) / rx) ** 2) - ((y - cy) / ry) ** 2);
    const blotch = 0.5 * Math.sin(131 * x + 2.1 * Math.sin(97 * y + turn)) * Math.cos(118 * y + 1.7 * turn) + 0.5 * Math.sin(263 * x - 211 * y + 3 * turn);
    const red = 0.9 * at(0, -0.006, 0.015, 0.012) + 0.65 * at(0.043, -0.005, 0.014, 0.013) + 0.35 * at(0, -0.063, 0.015, 0.01) + 0.25 * blotch * (1 - y / 0.1);
    const ring = (0.75 + 0.35 * aged - 0.35 * young) * at(0.0305, 0.0235, 0.021, 0.0135);
    const corner = at(0.026, -0.036, 0.008, 0.01) + 0.5 * at(0.02, -0.012, 0.006, 0.008);
    const side = smoothstep(0.05, 0.066, Math.abs(x));
    const light = (1 + (0.035 + 0.03 * aged) * blotch) * (1 + 0.035 * at(0, 0.066, 0.03, 0.02)) * (1 - 0.16 * corner) * (1 - 0.05 * side);
    return [light * (1 + 0.03 * red) * (1 - 0.2 * ring), light * (1 - 0.12 * red) * (1 - 0.26 * ring), light * (1 - 0.15 * red) * (1 - 0.25 * ring)];
  }

  #eyes(mb) {
    const lower = this.grid[ROW['lower lid']].slice(EYE_FROM, EYE_TO + 1);
    const upper = this.grid[ROW['upper lid']].slice(EYE_FROM, EYE_TO + 1);
    const rim = [...lower, ...upper.slice(1, -1).reverse()];
    const count = rim.length;
    const look = [EYE.x - 0.0004, EYE.y + 0.0003];
    const surface = (x, y, off) => EYE.z + 0.0112 * Math.sqrt(Math.max(0, 1 - ((x - EYE.x) / 0.0185) ** 2 - ((y - EYE.y) / 0.0145) ** 2)) + off;
    const iris = 0.0053;
    /** What the upper lid shades: 0 at the lower lid, 1 under the upper one. */
    const lidShade = rim.map((p, k) => (k > 0 && k < 6 ? 0 : k === 0 || k === 6 ? 0.55 : 1));
    const eye = (light, dark) => (r, k) => vlerp(light[r], dark[r], lidShade[k]);
    for (const s of [1, -1]) {
      const place = (x, y, off) => this.out([x * s, y, surface(x, y, off)]);
      const ring = (radius, off) =>
        rim.map((p) => {
          const a = Math.atan2(p[1] - look[1], p[0] - look[0]);
          // Stay inside the lids: the upper lid covers the top of the iris.
          const reach = Math.hypot(p[0] - look[0], (p[1] - look[1] ) );
          const d = Math.min(radius, reach * 0.985);
          return place(look[0] + Math.cos(a) * d, look[1] + Math.sin(a) * d, off);
        });
      // The lid margin: from the edge of the face grid down onto the eyeball.
      const lid = rim.map((p) => this.out([p[0] * s, p[1], p[2]]));
      const inner = (f, off) => rim.map((p) => place(lerp(EYE.x, p[0], f), lerp(EYE.y, p[1], f), off));
      const outside = () => [0, 0, 1];
      const common = { material: MATERIAL.solid, slot: SLOT.FIXED, weights: this.weights, closed: true, outside };
      mb.grid([lid, inner(0.955, 0.0001)], { ...common, slot: SLOT.SKIN, shade: eye([[0.62, 0.52, 0.5], [0.5, 0.36, 0.33]], [[0.32, 0.26, 0.25], [0.14, 0.1, 0.09]]), ao: 0.85 });
      mb.grid([inner(0.955, 0.0001), ring(iris * 1.04, 0.0004)], {
        ...common,
        shade: eye([[0.42, 0.33, 0.3], [0.54, 0.5, 0.46]], [[0.13, 0.1, 0.09], [0.3, 0.27, 0.25]]),
        ao: 0.9,
      });
      mb.grid([ring(iris * 1.04, 0.0004), ring(iris * 0.5, 0.0008), rim.map(() => place(look[0], look[1], 0.001))], {
        ...common,
        shade: eye([[0.035, 0.022, 0.018], [0.13, 0.07, 0.04], [0.012, 0.01, 0.01]], [[0.02, 0.013, 0.011], [0.04, 0.024, 0.017], [0.01, 0.008, 0.008]]),
        ao: 0.95,
      });
      // The sky in the eye, on the same side in both.
      const glint = [[-0.0002, 0.0019], [0.0013, 0.0021], [0.0014, 0.0008], [0, 0.0006]].map(([dx, dy]) => place(look[0] + dx * s, look[1] + dy, 0.0013));
      mb.grid([[glint[0], glint[1]], [glint[3], glint[2]]], { ...common, closed: false, shade: [0.55, 0.57, 0.6], ao: 1 });
      if (count < 6) throw new Error('eye without rim');
    }
  }

  addEars(mb, { stud = null } = {}) {
    const columns = 14;
    for (const s of [1, -1]) {
      const base = [0.0676 * this.shape.width, 0.0065, -0.008];
      const up = vnorm([0.0, 0.985, -0.17]);
      const backwards = vnorm([0.27, -0.16, -0.95]);
      const outwards = vnorm(vcross(backwards, up)); // away from the head, a little to the front
      const size = 0.95 + 0.09 * this.shape.aged;
      const outline = (a, f, lift) => {
        const c = Math.cos(a);
        const si = Math.sin(a);
        const h = (si > 0 ? 0.0305 : 0.0275) * size;
        const w = si > -0.25 ? 0.0165 : lerp(0.0165, 0.0095, clamp((-si - 0.25) / 0.6, 0, 1));
        const p = vadd(vmad(base, up, h * si * f), vscale(backwards, w * c * f + 0.0065));
        const flare = lift * (0.32 + 0.4 * smoothstep(-0.8, 0.7, c));
        const q = vmad(p, outwards, flare);
        return this.out([q[0] * s, q[1], q[2]]);
      };
      const ring = (f, lift) => Array.from({ length: columns }, (_, k) => outline((2 * Math.PI * k) / columns, f, lift));
      const hub = ring(0.01, 0.0005);
      mb.grid([ring(0.8, -0.006), ring(1, 0.0045), ring(0.99, 0.0085), ring(0.8, 0.0075), ring(0.62, 0.0035), hub], {
        material: MATERIAL.skin,
        slot: SLOT.SKIN,
        weights: this.weights,
        closed: true,
        shade: (r, k) => [1.02, 0.9, 0.86].map((v) => v * SKIN * [0.85, 0.97, 1, 0.92, 0.74, 0.5][r] * (Math.sin((2 * Math.PI * k) / columns) < -0.5 ? 1.04 : 1)),
        ao: (r) => [0.5, 0.85, 1, 0.8, 0.6, 0.4][r],
        outside: (p, r) => (r === 0 ? vsub(p, this.out([base[0] * s, base[1], base[2] - 0.004])) : [outwards[0] * s, outwards[1], outwards[2]]),
      });
      if (stud) {
        const [x, y, z] = [base[0] + 0.0055, base[1] - 0.0235, base[2] + 0.004];
        ball(mb, this.out([x * s, y, z]), stud.radius * this.shape.scale, { shade: stud.colour, weights: this.weights, slot: SLOT.FIXED, material: MATERIAL.solid });
      }
    }
  }

  /**
   * One tuft of hair on the skin: a quadrilateral from a wide root to a narrow end.
   * @param {[number, number]} root middle of the root, x and y on the face @param {[number, number]} end
   * @param {number} width of the root @param {[number, number]} off how far root and end stand off the skin
   */
  #tuft(mb, root, end, width, off, shade, mirror) {
    const [dx, dy] = [end[0] - root[0], end[1] - root[1]];
    const l = Math.hypot(dx, dy) || 1;
    const [ax, ay] = [(-dy / l) * width * 0.5, (dx / l) * width * 0.5];
    const at = ([x, y], f, o) => {
      const [px, py] = [x + ax * f, y + ay * f];
      return this.out([px * mirror, py, this.surfaceZ(Math.abs(px), py) + o]);
    };
    mb.grid([[at(root, -1, off[0]), at(root, 1, off[0])], [at(end, -0.35, off[1]), at(end, 0.35, off[1])]], {
      material: MATERIAL.hair, slot: SLOT.HAIR, weights: this.weights, shade: (r) => shade * (r ? 1.12 : 0.92), ao: (r) => (r ? 0.95 : 0.8) * DEEP, outside: () => [0, 0.1, 1],
    });
  }

  /** Eyebrows: tufts that overlap like tiles, steep beside the nose and flat towards the temple, so that no edge is even. */
  addEyebrows(mb, { thickness = 1, lift = 0 } = {}) {
    const line = openCurve([[0.0105, 0.0448], [0.018, 0.0462], [0.026, 0.0477], [0.035, 0.0485], [0.0435, 0.0471], [0.0515, 0.0436]]);
    const half = openCurve([[0.0105, 0.0019], [0.018, 0.0025], [0.026, 0.0024], [0.035, 0.002], [0.0435, 0.0014], [0.0515, 0.0006]]);
    const tufts = 8;
    for (const s of [1, -1]) {
      const at = (x, side, off) => {
        const y = line(x) + lift + side * half(x) * thickness;
        return this.out([x * s, y, this.surfaceZ(x, y) + off]);
      };
      for (let i = 0; i < tufts; i++) {
        const x = lerp(0.0102, 0.0425, i / (tufts - 1));
        const long = lerp(0.0068, 0.0092, i / (tufts - 1));
        const ragged = [0.18, -0.12, 0.06, -0.2][i % 4];
        const off = 0.0007 + 0.0003 * (i % 2);
        mb.grid([[at(x, -1 + ragged, off), at(x + 0.0022, 0.72 + ragged, off)], [at(x + long, -0.1 + ragged, off + 0.0004), at(x + long + 0.0012, 0.95 + ragged, off + 0.0004)]], {
          material: MATERIAL.hair, slot: SLOT.HAIR, weights: this.weights, shade: (r) => (r ? 1.12 : 0.92) + ragged * 0.4, ao: 0.92, outside: () => [0, 0.1, 1],
        });
      }
    }
  }

  /** z of the face at (x, y) in head space, by interpolation in the grid. */
  surfaceZ(x, y) {
    const g = this.grid;
    let best = null;
    for (let r = 0; r + 1 < g.length; r++) {
      for (let c = 0; c + 3 < COLUMNS.length; c++) {
        const [a, b, d, e] = [g[r][c], g[r][c + 1], g[r + 1][c], g[r + 1][c + 1]];
        for (const [p, q, t] of [[a, b, e], [a, e, d]]) {
          const den = (q[1] - t[1]) * (p[0] - t[0]) + (t[0] - q[0]) * (p[1] - t[1]);
          if (Math.abs(den) < 1e-12) continue;
          const u = ((q[1] - t[1]) * (x - t[0]) + (t[0] - q[0]) * (y - t[1])) / den;
          const v = ((t[1] - p[1]) * (x - t[0]) + (p[0] - t[0]) * (y - t[1])) / den;
          const w = 1 - u - v;
          if (u < -1e-6 || v < -1e-6 || w < -1e-6) continue;
          const z = u * p[2] + v * q[2] + w * t[2];
          if (best === null || z > best) best = z;
        }
      }
    }
    return best ?? 0.08;
  }

  /** Copy of part of the face pushed outwards, in hair colour. `cover(row name, point)` gives the thickness in metres. */
  #overlay(mb, cover, shade = 1) {
    const n = COLUMNS.length;
    const middle = n - 1;
    const full = this.#full(this.grid);
    const centre = [0, -0.03, 0.02];
    const thick = full.map((row, r) => row.map((p) => cover(ROWS[r][5], p)));
    const rows = full.map((row, r) => row.map((p, k) => this.out(vmad(p, vnorm(vsub(p, centre)), Math.max(thick[r][k], -0.006)))));
    mb.grid(rows, {
      material: MATERIAL.hair,
      slot: SLOT.HAIR,
      weights: this.weights,
      shade: (r, k) => shade * (0.88 + 0.2 * ((k * 7 + r * 5) % 4) / 3),
      ao: (r) => (r <= 1 ? 0.65 : 1) * DEEP,
      outside: (p) => vsub(p, this.out(centre)),
      skip: (r, k) => {
        const c = Math.min(Math.abs(k - middle), Math.abs(k + 1 - middle));
        if (r === ROW['lower lid'] && c >= EYE_FROM && c < EYE_TO) return true;
        return Math.max(thick[r][k], thick[r][k + 1], thick[r + 1][k], thick[r + 1][k + 1]) <= 0;
      },
    });
  }

  /** Two layers of tufts that fall from under the nose to both sides. */
  addMoustache(mb, { width = 0.0255, thickness = 0.0032 } = {}) {
    const full = thickness / 0.0032;
    for (const mirror of [1, -1]) {
      for (const [layer, count] of [[0, 6], [1, 5]]) {
        for (let i = 0; i < count; i++) {
          const a = (i + 0.35 + 0.4 * layer) / count;
          const x = 0.0008 + a * width * 0.8;
          const uneven = [0.1, -0.16, 0.05, -0.08, 0.14, -0.1][(i + 2 * layer) % 6];
          const top = -0.0205 - 0.0062 * a * a - 0.0022 * layer;
          const long = (0.0078 + 0.0028 * a) * (0.85 + 0.15 * full + uneven);
          const turn = 0.25 + 0.95 * a; // from straight down to outwards
          const end = [x + Math.sin(turn) * long, this.level(top - Math.cos(turn) * long)];
          const off = (0.0009 + 0.0011 * (1 - layer)) * full;
          this.#tuft(mb, [x, this.level(top)], end, 0.0072 - 0.0016 * a, [off, off * 0.8 + 0.0004], 0.95 + 0.8 * uneven, mirror);
        }
      }
    }
  }

  /** Metres inside a full beard: below a line from the corner of the mouth to the ear, outside the lips. */
  #insideBeard([x, y0]) {
    const y = y0 < 0.02 ? 0.02 + (y0 - 0.02) / this.shape.long : y0;
    const line = lerp(-0.024, 0.014, smoothstep(0.024, 0.062, Math.abs(x)));
    const mouth = (Math.hypot(x / 0.027, (y + 0.0345) / 0.0125) - 1) * 0.0125;
    return Math.min(line - y, mouth);
  }

  /** Grows out of the skin over a finger's breadth, not from an edge; round it the skin is dark already (addFace). */
  addBeard(mb, { thickness = 0.006 } = {}) {
    this.#overlay(mb, (name, p) => {
      if (name === 'throat') return thickness * 0.4;
      const inside = this.#insideBeard(p) - 0.001;
      return inside > 0 ? 0.0004 + thickness * smoothstep(-0.004, 0.02, inside) : inside;
    });
  }

  /**
   * Hair that covers the scalp from the hairline to the crown.
   * @param {object} o
   * @param {keyof typeof HAIRLINES | 'bald'} o.style
   * @param {number} [o.volume]
   * @param {import('../shared/rng.js').Rng} o.rng
   */
  addHair(mb, { style = 'short', volume = 1, rng } = {}) {
    if (style === 'bald' || style === 'receding' || style === 'wreath' || this.shape.forehead > 0.005) this.#scalp(mb, style === 'wreath');
    if (style === 'bald') return;
    const line = HAIRLINES[style];
    if (!line) throw new Error(`head: no hair style "${style}"`);
    const half = this.#hairline(style);
    const right = half.slice(1, -1).reverse().map(([x, y, z]) => [-x, y, z]);
    const ring = [...half, ...right];
    const pole = vsub(line.pole ?? [0, 0.139, -0.024], C);
    const steps = [0, 0.03, 0.1, 0.22, 0.38, 0.55, 0.72, 0.87, 1];
    // Hair does not lie like a cap: locks stand a little higher or lower than their neighbours.
    const uneven = steps.map((t) => ring.map(() => (t > 0.05 && t < 1 ? rng.range(-0.0016, 0.0016) * (style.startsWith('tied') ? 0.45 : 1) : 0)));
    const rows = steps.map((t, r) =>
      ring.map((b, k) => {
        const from = vsub(b, C);
        const dir = slerp(vnorm(from), vnorm(pole), t);
        const onSkull = skull(dir);
        // Leave the hairline where it is and settle onto the skull a little further up.
        const start = vmad(C, vnorm(dir), Math.hypot(...from));
        const base = vlerp(start, onSkull, smoothstep(0, 0.4, t));
        const depth = line.depth(t, dir, k / ring.length) * volume * (1 - 0.15 * this.shape.young) + uneven[r][k];
        return this.out(vmad(base, vnorm(vadd(dir, [0, 0.12, 0])), t === 0 ? -0.002 : depth));
      }),
    );
    mb.grid(rows, {
      material: MATERIAL.hair,
      slot: SLOT.HAIR,
      weights: this.weights,
      closed: true,
      uv: style.startsWith('tied') ? (p) => this.#combedBack(p) : undefined,
      shade: (r, k, p) => line.shade(steps[r], k, (p[0] - this.origin[0]) / this.shape.scale),
      ao: (r) => (r <= 1 ? 0.8 : 1) * DEEP,
      outside: (p) => vsub(p, this.out(C)),
    });
    if (style !== 'wreath') this.#fringe(mb, style, ring, pole, rng);
    // The underside, where the hair stands off the head: seen from below and from the front.
    const from = half.findIndex(([, y]) => y < 0.03);
    const under = ring.map((b, k) => {
      const c = Math.min(k, ring.length - k);
      const inwards = c >= from ? 1 : 0;
      return this.out([b[0] * lerp(1, 0.7, inwards), b[1] + 0.006 * inwards, lerp(b[2], b[2] * 0.62 + 0.004, inwards)]);
    });
    mb.grid([rows[1], under], {
      material: MATERIAL.hair,
      slot: SLOT.HAIR,
      weights: this.weights,
      closed: true,
      shade: 0.6,
      ao: 0.35,
      outside: () => [0, -1, 0],
      skip: (r, k) => Math.min(k, ring.length - k) < from || Math.min(k + 1, ring.length - k - 1) < from,
    });
  }

  /** Points of the hairline from the middle of the forehead to the nape, on this head. */
  #hairline(style) {
    return HAIRLINES[style].points.map(([x, y, z], i) => {
      const back = this.shape.forehead * smoothstep(6, 2, i);
      return [x * this.shape.width * (1 - 1.2 * back), y + 0.75 * back, z - back];
    });
  }

  /**
   * Single strands along the hairline from temple to temple, combed the way the hair lies and each of another length, so that it has
   * no edge.
   */
  #fringe(mb, style, ring, pole, rng) {
    const { long: most = 0.017, slant = 62, part = 0, count = 30 } = HAIRLINES[style].fringe ?? {};
    const last = 7.4; // as far as the temples, counted in points of the hairline
    for (let i = 0; i < count; i++) {
      const at = lerp(-last, last, (i + rng.range(0, 1)) / count);
      const [a, b] = [Math.floor(at), Math.floor(at) + 1].map((j) => ring[(j + ring.length) % ring.length]);
      const root = vlerp(a, b, at - Math.floor(at));
      const outwards = vnorm(vsub(root, C));
      const along = vnorm(vsub(b, a));
      // Down onto the face, away from the crown.
      const down = vnorm(vcross(vcross(outwards, vnorm(vsub(pole, outwards))), outwards));
      const onFace = vscale(down, -1);
      const turn = (slant + rng.range(-16, 16)) * DEG * (at > part ? 1 : -1);
      const way = vadd(vscale(onFace, Math.cos(turn)), vscale(along, Math.sin(turn)));
      const beside = vcross(outwards, way);
      const long = most * rng.range(0.4, 1.1) * (1 - 0.4 * Math.abs(at) / last);
      const wide = rng.range(0.0011, 0.002);
      const start = vmad(vmad(root, way, -0.35 * long), outwards, 0.0032);
      // The forehead is round: a straight strand would end in it.
      const end = vmad(vmad(root, way, long), outwards, 0.0007 + (long * long) / 0.17);
      const corner = (p, side, f) => this.out(vmad(p, beside, side * wide * f));
      const shade = rng.range(0.85, 1.25);
      mb.grid([[corner(start, -1, 1), corner(start, 1, 1)], [corner(end, -1, 0.35), corner(end, 1, 0.35)]], {
        material: MATERIAL.hair, slot: SLOT.HAIR, weights: this.weights, shade, ao: 0.8 * DEEP, outside: () => outwards,
      });
    }
  }

  /** Texture coordinates of hair drawn back to a knot or plait: strands meet there, the same on both sides of the parting. */
  #combedBack(p) {
    const s = this.shape.scale;
    const [x, y, z] = vsub(p, this.out(C)).map((v) => v / s);
    const beside = Math.hypot(x, y);
    return [0.085 * Math.atan2(Math.abs(x), y), 0.1 * Math.atan2(beside, -z)];
  }

  /** Bare scalp for bald heads: closes the skull behind the face. `wreath`: hair at the sides and behind lies over it. */
  #scalp(mb, wreath = false) {
    // Round the ears, but not down before them where others have sideburns.
    const half = CLIPPED.map((p, i) => ({ 8: [0.0666, 0.0355, 0.0265], 9: [0.0686, 0.0365, 0.0185], 10: [0.0698, 0.0375, 0.011], 11: [0.0705, 0.038, 0.0045] })[i] ?? p);
    const ring = [...half, ...half.slice(1, -1).reverse().map(([x, y, z]) => [-x, y, z])];
    const pole = vsub([0, 0.139, -0.024], C);
    const rows = [0, 0.15, 0.35, 0.55, 0.75, 0.9, 1].map((t) =>
      ring.map((b) => {
        const from = vsub(b, C);
        const dir = slerp(vnorm(from), vnorm(pole), t);
        const under = wreath ? 0.0085 * smoothstep(0.02, 0.16, 0.5 - 0.66 * dir[2] - dir[1]) : 0;
        return this.out(vlerp(vmad(C, dir, Math.hypot(...from) - 0.0008 - under), skull(dir, -0.0003 - under), smoothstep(0, 0.4, t)));
      }),
    );
    mb.grid(rows, { material: MATERIAL.skin, slot: SLOT.SKIN, weights: this.weights, closed: true, shade: SKIN - 0.01, ao: 1, outside: (p) => vsub(p, this.out(C)) });
  }

  /** Knot of hair at the back of the head. */
  addBun(mb, { radius = 0.034, y = 0.0, z = -0.103 } = {}) {
    const rows = [];
    const segments = 14;
    for (let i = 0; i <= 7; i++) {
      const v = (i / 7) * Math.PI;
      rows.push(
        Array.from({ length: segments }, (_, k) => {
          const a = (2 * Math.PI * k) / segments;
          const twist = 1 + 0.07 * Math.cos(3 * a + v * 2.2);
          return this.out([radius * 1.08 * Math.sin(v) * Math.sin(a) * twist, y + radius * Math.sin(v) * Math.cos(a) * twist, z - radius * 0.78 * Math.cos(v)]);
        }),
      );
    }
    mb.grid(rows, { material: MATERIAL.hair, slot: SLOT.HAIR, weights: this.weights, closed: true, crosswise: true, shade: (r, k) => 0.8 + 0.3 * ((k + r) % 3) / 2, ao: (r) => (r > 5 ? 0.6 : 1) * DEEP, outside: (p) => vsub(p, this.out([0, y, z])) });
  }

  /** Plait hanging down the back. `length` in metres below the nape. */
  addBraid(mb, { length = 0.38, radius = 0.017, offset = 0, y = -0.01 } = {}) {
    const f = this.form;
    const start = this.out([offset, y, -0.092]);
    const count = 22;
    const segments = 7;
    const rows = [];
    const at = [];
    for (let i = 0; i <= count; i++) {
      const t = i / count;
      const py = start[1] - length * t;
      const back = f.trunk(Math.min(py, f.body.neck[1] + 0.02), Math.PI, 0.022 + radius);
      const z = lerp(start[2], Math.min(back[2], start[2] + 0.012), smoothstep(0, 0.3, t));
      const r = radius * (1 - 0.55 * t) * (1 + 0.2 * Math.sin(i * Math.PI)) * (i % 2 ? 1.14 : 0.86) * (i === count ? 0.05 : 1);
      const sway = (i % 2 ? 1 : -1) * radius * 0.16;
      at.push(py);
      rows.push(Array.from({ length: segments }, (_, k) => {
        const a = (2 * Math.PI * k) / segments;
        return [start[0] + sway + r * 1.12 * Math.sin(a), py, z + r * 0.85 * Math.cos(a)];
      }));
    }
    mb.grid(rows, {
      material: MATERIAL.hair,
      slot: SLOT.HAIR,
      closed: true,
      weights: (i) => {
        const h = smoothstep(f.body.neck[1] - 0.02, f.body.head[1] - 0.02, at[i]);
        const n = smoothstep(f.body.neck[1] - 0.12, f.body.neck[1] - 0.01, at[i]) * (1 - h);
        const low = smoothstep(f.body.chest[1] + 0.06, f.body.chest[1] - 0.08, at[i]);
        return [[JOINT.head, h], [JOINT.neck, n], [JOINT.chest, (1 - h - n) * (1 - low)], [JOINT.spine, (1 - h - n) * low]];
      },
      shade: (r, k) => (r % 2 ? 1.1 : 0.72) * (0.9 + 0.1 * (k % 2)),
      ao: (r) => (r % 2 ? 1 : 0.75) * DEEP,
    });
  }

  /** Round dot on the forehead, an ordinary ornament of many women. */
  addBindi(mb, { radius = 0.0036, y = 0.0535, colour = [0.42, 0.04, 0.07] } = {}) {
    const n = 8;
    const ring = (f) => Array.from({ length: n }, (_, k) => {
      const a = (2 * Math.PI * k) / n;
      const [px, py] = [radius * f * Math.sin(a), y + radius * f * Math.cos(a)];
      return this.out([px, py, this.surfaceZ(Math.abs(px), py) + 0.0007]);
    });
    mb.grid([ring(1), ring(0.02)], { material: MATERIAL.solid, slot: SLOT.FIXED, weights: this.weights, closed: true, shade: colour, ao: 1, outside: () => [0, 0, 1] });
  }

  /** Spectacle frames: horn, not wire, which would be thinner than a pixel two steps away. */
  addSpectacles(mb, { colour = [0.12, 0.1, 0.1], radius = 0.0205 } = {}) {
    const wire = (points, r) => tube(mb, points.map((p) => this.out(p)), r * this.shape.scale, { material: MATERIAL.solid, slot: SLOT.FIXED, shade: colour, weights: this.weights, sides: 4 });
    const z = 0.0885;
    for (const s of [1, -1]) {
      const ring = Array.from({ length: 13 }, (_, k) => {
        const a = (2 * Math.PI * k) / 12;
        const x = 0.0315 + radius * 1.08 * Math.cos(a);
        return [s * x, 0.0265 + radius * 0.82 * Math.sin(a), z - 0.35 * (x - 0.012) * Math.max(0, (x - 0.012) / 0.045)];
      });
      wire(ring, 0.002);
      wire([[s * 0.0535, 0.032, z - 0.0145], [s * 0.066 * this.shape.width, 0.0325, 0.05], [s * 0.0725 * this.shape.width, 0.0325, 0.002], [s * 0.073 * this.shape.width, 0.026, -0.014]], 0.0018);
    }
    wire([[-0.0098, 0.029, z], [0, 0.0318, z + 0.0035], [0.0098, 0.029, z]], 0.0018);
  }
}

// --- hairlines ------------------------------------------------------------------------------------------------

/** How much of the sky gets into a mass of hair: what looks matt and nearly black in daylight would otherwise mirror it. */
const DEEP = 0.5;
/** Distance of a point of the face from a piece of the hairline, seen from in front. */
const toSegment = ([x, y], [ax, ay], [bx, by]) => {
  const [dx, dy] = [bx - ax, by - ay];
  const t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1);
  return Math.hypot(x - ax - dx * t, y - ay - dy * t);
};

/** From the middle of the forehead along the character's left side to the nape; points on the skin in head space. */
const CLIPPED = [
  [0, 0.0935, 0.078], [0.013, 0.0935, 0.0765], [0.026, 0.0915, 0.0715], [0.0385, 0.087, 0.064], [0.0475, 0.0775, 0.0565], [0.0535, 0.0645, 0.052], [0.0595, 0.05, 0.043],
  [0.0635, 0.034, 0.0345], [0.066, 0.0165, 0.028], [0.0675, 0.0015, 0.0215], [0.0692, 0.0015, 0.0125], [0.0702, 0.021, 0.007], [0.0708, 0.0385, 0.0005], [0.0712, 0.0425, -0.0115],
  [0.071, 0.031, -0.026], [0.0685, 0.009, -0.0345], [0.062, -0.0145, -0.0465], [0.0505, -0.0335, -0.058], [0.0345, -0.0435, -0.0665], [0.017, -0.047, -0.0705], [0, -0.0475, -0.0715],
];
/** Hair that has grown over the upper edge of the ears. */
const SHORT = CLIPPED.map((p, i) => ({ 11: [0.0712, 0.0195, 0.0075], 12: [0.0742, 0.031, 0.0005], 13: [0.0768, 0.0322, -0.0125], 14: [0.0755, 0.0245, -0.027], 15: [0.0702, 0.0065, -0.0345] })[i] ?? p);
const strands = (t, k) => 0.86 + 0.26 * (((k * 5) % 7) / 6) * (0.6 + 0.4 * t);
/** Locks: neighbouring strands lie together, -1 to 1. */
const locks = (dir, n, turn = 0) => {
  const a = Math.atan2(dir[0], dir[2]) + turn * dir[1];
  return 0.6 * Math.sin(n * a + 2.1 * Math.sin(3 * a)) + 0.4 * Math.sin(1.7 * n * a + 1.3);
};
/** 1 on a parting that runs back from the forehead at a sideways distance, wide: metres on the unit sphere. */
const parting = (dir, at, wide) => Math.exp(-(((dir[0] - at) / wide) ** 2)) * smoothstep(-0.15, 0.3, dir[2]) * smoothstep(0.2, 0.6, dir[1]);

/** Thickness of a haircut: at the nape, at the sides, on top. */
const crop = (dir, nape, sides, top) => lerp(lerp(nape, sides, smoothstep(-0.75, -0.1, dir[1])), top, smoothstep(0.3, 0.92, dir[1]));

/**
 * Points: where the hair begins. Depth: how far it stands off the head, by the way from the hairline to the crown (0 to 1) and
 * the direction from the middle of the head. Pole: the middle of the hair, the crown if nothing else is said. Fringe: the small
 * strands at the hairline (see #fringe): their greatest length, how far they are combed aside, degrees, and from which point of
 * the line on, to the left and to the right.
 */
const HAIRLINES = {
  short: {
    points: SHORT,
    depth: (t, dir) => lerp(0.0022, crop(dir, 0.0035, 0.005, 0.0135) + 0.004 * smoothstep(0.2, 0.9, dir[2]) * smoothstep(0.3, 0.8, dir[1]) + 0.0011 * locks(dir, 9), smoothstep(0, 0.25, t)),
    shade: (t, k) => strands(t, k),
  },
  // Parted on the left and combed over to the right.
  side: {
    points: SHORT,
    depth: (t, dir) => {
      const over = smoothstep(0.42, 0.2, dir[0]) * smoothstep(-0.95, -0.1, dir[0]);
      const top = smoothstep(0.25, 0.85, dir[1]);
      return lerp(0.0022, crop(dir, 0.003, 0.0045, 0.0105) + 0.0085 * over * top * smoothstep(-0.6, 0.4, dir[2]) + 0.0009 * locks(dir, 8, 1.2) - 0.0075 * parting(dir, 0.4, 0.05), smoothstep(0, 0.22, t));
    },
    shade: (t, k, x) => (Math.abs(x - 0.0345) < 0.0035 && t < 0.6 && t > 0 ? 1.5 : 1) * strands(t, k),
    fringe: { part: 2.7 },
  },
  // Short at the sides, brushed up in front.
  swept: {
    points: SHORT.map(([x, y, z], i) => [x, y - 0.002 * smoothstep(5, 0, i), z + 0.001 * smoothstep(5, 0, i)]),
    depth: (t, dir) => lerp(0.003, crop(dir, 0.0022, 0.003, 0.0155) + 0.0135 * smoothstep(0.0, 0.75, dir[2]) * smoothstep(0.45, 0.8, dir[1]) + 0.0021 * locks(dir, 11) * smoothstep(0.3, 0.8, dir[1]), smoothstep(0, 0.14, t)),
    shade: (t, k) => strands(t, k),
  },
  curly: {
    points: SHORT.map(([x, y, z], i) => [x * 1.01, y - 0.003 * smoothstep(5, 0, i), z + 0.002]),
    depth: (t, dir) => {
      const curl = Math.sin(23 * dir[0] + 1.7 * Math.sin(9 * dir[1])) * Math.sin(21 * dir[1] + 4 * dir[2]) + 0.7 * Math.sin(19 * dir[2] + 11 * dir[0]);
      return lerp(0.004, crop(dir, 0.006, 0.0105, 0.0195) + 0.0027 * curl, smoothstep(0, 0.12, t));
    },
    shade: (t, k) => 0.8 + 0.34 * (((k * 5 + Math.round(t * 9) * 3) % 7) / 6),
  },
  // Clipped to a few millimetres.
  crew: {
    points: CLIPPED.map(([x, y, z], i) => [x, y + 0.003 * smoothstep(6, 1, i), z - 0.003 * smoothstep(6, 1, i)]),
    depth: (t, dir) => lerp(0.0012, crop(dir, 0.0014, 0.002, 0.0052), smoothstep(0, 0.2, t)),
    shade: (t, k) => 1.12 * strands(t, k),
    fringe: { long: 0.0065, slant: 20, count: 34 },
  },
  // Only at the sides and the back.
  wreath: {
    points: [
      ...[[0, 0.122, -0.052], [0.014, 0.121, -0.051], [0.029, 0.116, -0.046], [0.043, 0.106, -0.035], [0.054, 0.092, -0.017], [0.0615, 0.075, 0.001], [0.066, 0.0585, 0.0055], [0.0695, 0.048, -0.002]].map((p) => skull(vsub(p, C), 0.0005)),
      ...CLIPPED.slice(13),
    ],
    pole: [0, 0.045, -0.1],
    depth: (t, dir) => lerp(0.0012, crop(dir, 0.0035, 0.0062, 0.0055) + 0.0009 * locks(dir, 9), smoothstep(0, 0.4, t)),
    shade: (t, k) => strands(t, k),
  },
  boy: {
    points: SHORT.map(([x, y, z], i) => [x, y - 0.006 * smoothstep(5, 0, i), z + 0.003 * smoothstep(5, 0, i)]),
    depth: (t, dir) => lerp(0.0025, crop(dir, 0.005, 0.007, 0.014) + 0.0045 * smoothstep(0.35, 0.9, dir[2]) * smoothstep(0.1, 0.6, dir[1]), smoothstep(0, 0.22, t)),
    shade: (t, k) => strands(t, k),
  },
  receding: {
    points: SHORT.map(([x, y, z], i) => {
      const back = [0.022, 0.024, 0.028, 0.03, 0.024, 0.014, 0.006][i] ?? 0;
      return [x * (1 - back), y + back * 0.72, z - back * 1.05];
    }),
    depth: (t, dir) => lerp(0.002, crop(dir, 0.004, 0.005, 0.0065), smoothstep(0, 0.25, t)),
    shade: (t, k) => strands(t, k),
  },
  // Combed back from a middle parting and tied behind; covers the top of the ears.
  tied: {
    points: [
      [0, 0.0915, 0.0795], [0.004, 0.0905, 0.0793], [0.017, 0.087, 0.0775], [0.031, 0.079, 0.0725], [0.0435, 0.067, 0.0635], [0.053, 0.0525, 0.053], [0.0605, 0.0365, 0.0405],
      [0.0655, 0.022, 0.0285], [0.0695, 0.0145, 0.0145], [0.0722, 0.0135, 0], [0.0727, 0.01, -0.0165], [0.069, -0.0025, -0.0335], [0.0605, -0.0195, -0.049], [0.047, -0.034, -0.0605], [0.0305, -0.0425, -0.068], [0.0145, -0.046, -0.0712], [0, -0.0465, -0.072],
    ],
    depth: (t, dir) => {
      return lerp(0.003, 0.0105, smoothstep(0, 0.2, t)) - 0.0075 * parting(dir, 0, 0.045);
    },
    shade: (t, k, x) => (Math.abs(x) < 0.0025 && t < 0.62 ? 1.55 : 1) * strands(t, k),
    fringe: { long: 0.012, slant: 66 },
  },
  // Parted on the left, fuller over the forehead and the ears.
  'tied side': {
    points: 'tied',
    depth: (t, dir) => lerp(0.0045, 0.0125 + 0.0045 * smoothstep(0.35, 0.1, dir[0]) * smoothstep(0.1, 0.7, dir[2]) * smoothstep(0.2, 0.7, dir[1]) + 0.001 * locks(dir, 7), smoothstep(0, 0.2, t)) - 0.009 * parting(dir, 0.36, 0.05),
    shade: (t, k, x) => (Math.abs(x - 0.031) < 0.0035 && t < 0.55 ? 1.5 : 1) * strands(t, k),
    fringe: { long: 0.012, slant: 66, part: 3.1 },
  },
  // Drawn straight back without a parting.
  'tied back': {
    points: 'tied',
    depth: (t, dir) => lerp(0.003, 0.0095 + 0.007 * smoothstep(0.35, 0.95, dir[1]) + 0.0012 * locks(dir, 10), smoothstep(0, 0.22, t)),
    shade: (t, k) => strands(t, k),
    fringe: { long: 0.011, slant: 58 },
  },
  // Chin-length, for children.
  bob: {
    points: [
      [0, 0.083, 0.0835], [0.012, 0.0825, 0.0825], [0.025, 0.0795, 0.079], [0.0375, 0.073, 0.0725], [0.048, 0.062, 0.063], [0.0565, 0.044, 0.0525], [0.063, 0.02, 0.041],
      [0.0675, -0.006, 0.031], [0.0705, -0.027, 0.02], [0.0725, -0.0355, 0.003], [0.0725, -0.0385, -0.016], [0.069, -0.042, -0.0345], [0.0605, -0.0455, -0.051], [0.047, -0.0485, -0.0635], [0.0305, -0.0505, -0.071], [0.0145, -0.0515, -0.0745], [0, -0.052, -0.0755],
    ],
    depth: (t, dir) => lerp(0.006, 0.0135 + 0.004 * smoothstep(0.3, -0.3, dir[1]), smoothstep(0, 0.18, t)),
    shade: (t, k) => strands(t, k),
    fringe: { long: 0.014, slant: 24, count: 34 },
  },
};

for (const line of Object.values(HAIRLINES)) if (typeof line.points === 'string') line.points = HAIRLINES[line.points].points;

function slerp(a, b, t) {
  const c = clamp(a[0] * b[0] + a[1] * b[1] + a[2] * b[2], -1, 1);
  const w = Math.acos(c);
  if (w < 1e-5) return a;
  const s = Math.sin(w);
  return vadd(vscale(a, Math.sin((1 - t) * w) / s), vscale(b, Math.sin(t * w) / s));
}

// --- small shapes shared with the accessories -----------------------------------------------------------------

export function ball(mb, centre, radius, o, segments = 6, stacks = 4) {
  const rows = [];
  for (let i = 0; i <= stacks; i++) {
    const v = (i / stacks) * Math.PI;
    rows.push(Array.from({ length: segments }, (_, k) => {
      const a = (2 * Math.PI * k) / segments;
      return [centre[0] + radius * Math.sin(v) * Math.sin(a), centre[1] + radius * Math.cos(v), centre[2] + radius * Math.sin(v) * Math.cos(a)];
    }));
  }
  mb.grid(rows, { ...o, closed: true, outside: (p) => vsub(p, centre) });
}

/** Round or flat tube along points. `o.radii` may hold [across, thick] per point for straps. */
export function tube(mb, points, radius, o) {
  const sides = o.sides ?? 6;
  let side = null;
  const rows = points.map((p, i) => {
    const a = points[Math.max(0, i - 1)];
    const b = points[Math.min(points.length - 1, i + 1)];
    const t = vnorm(vsub(b, a));
    if (side === null) side = vnorm(vcross(Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], t));
    side = vnorm(vmad(side, t, -(side[0] * t[0] + side[1] * t[1] + side[2] * t[2])));
    const up = vcross(t, side);
    const r = Array.isArray(radius) ? radius[i] : radius;
    const [ra, rb] = Array.isArray(r) ? r : [r, r];
    return Array.from({ length: sides }, (_, k) => {
      const angle = (2 * Math.PI * k) / sides + (o.phase ?? 0);
      return vadd(vmad(p, side, ra * Math.cos(angle)), vscale(up, rb * Math.sin(angle)));
    });
  });
  if (o.capped) {
    rows.unshift(rows[0].map(() => points[0].slice()));
    rows.push(rows.at(-1).map(() => points.at(-1).slice()));
  }
  mb.grid(rows, { ...o, closed: true, outside: (p, r) => vsub(p, points[clamp(o.capped ? r - 1 : r, 0, points.length - 1)]) });
}

