// From physical daylight (atmosphere.js) to what the shaders read: exposure, ambient light, and the sky as mirrored by
// surfaces of different roughness. Pure maths.

import { HARMONIC_FACTORS, SKY_HEIGHT, SKY_WIDTH, elevationOf } from './atmosphere.js';

/**
 * Radiance of a sunlit surface with albedo 1 on level ground becomes this value. With the tone curve of the renderer a grey card
 * (albedo 0.18) in the sun comes out at about 158 of 255, asphalt in the shade at 60 to 70 and a white wall that faces the sun at
 * 237: what a camera set for the street makes of a clear morning.
 */
const KEY = 2.3;

/** Average colour of plastered walls, tarmac and dust that take the place of the sky in a lane. Linear, modelled. */
const TOWN_ALBEDO = [0.44, 0.38, 0.3];

/** How far eye and camera get used to the colour of the light: 0 not at all, 1 until a grey card on level ground looks grey. */
const USED_TO = 0.8;

const luminance = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/**
 * The same daylight as it looks to somebody who has got used to its colour. A low sun behind haze is yellow by a third; without this
 * every pale wall and all paving would be so as well.
 * @param {import('./atmosphere.js').Daylight} daylight @param {number} [share] @returns {import('./atmosphere.js').Daylight}
 */
export function balanced(daylight, share = USED_TO) {
  const grey = luminance(daylight.levelIrradiance);
  const gain = daylight.levelIrradiance.map((v) => (grey / Math.max(v, 1e-9)) ** share);
  const rgb = (list) => list.map((v, i) => v * gain[i % 3]);
  return {
    ...daylight,
    sky: daylight.sky.map((v, i) => (i % 4 < 3 ? v * gain[i % 4] : v)),
    sun: rgb(daylight.sun), skyIrradiance: rgb(daylight.skyIrradiance), levelIrradiance: rgb(daylight.levelIrradiance),
    groundRadiance: rgb(daylight.groundRadiance), harmonics: rgb(daylight.harmonics),
  };
}

/** Factor from physical radiance to picture values in the open. */
export const exposureOf = ({ levelIrradiance }) => (KEY * Math.PI) / luminance(levelIrradiance);

/**
 * How the eye gets used to the light: it lets in more between houses, where only part of the sky is seen, and less when dazzled.
 * @param {number} open share of the sky that is visible from the eye, 0..1
 * @param {number} [dazzle] 0..1, see dazzleOf()
 */
export function adaptation(open, dazzle = 0) {
  const t = Math.min(1, Math.max(0, open));
  return (1 + 1.1 * (1 - t) ** 1.6) * (1 - 0.45 * dazzle);
}

/**
 * How dazzled one is: by the sun, when it stands in front of the eye and no houses hide it, and by pale sand all around.
 * @param {ArrayLike<number>} look direction of view @param {ArrayLike<number>} sunDir @param {number} open as above @param {boolean} sand
 */
export function dazzleOf(look, sunDir, open, sand) {
  const t = Math.min(1, Math.max(0, (look[0] * sunDir[0] + look[1] * sunDir[1] + look[2] * sunDir[2] - 0.5) / 0.45));
  return 0.6 * Math.min(1, Math.max(0, open)) * t * t * (3 - 2 * t) + (sand ? 0.4 : 0);
}

/** Harmonics as the shader sums them: factors of 1, x, y, z, xz, zy, 3yy - 1, xy, xx - zz. Nine vec4. */
export function harmonicTerms(harmonics, exposure) {
  const out = new Float32Array(36);
  for (let n = 0; n < 9; n++) for (let c = 0; c < 3; c++) out[n * 4 + c] = harmonics[n * 3 + c] * HARMONIC_FACTORS[n] * exposure;
  return out;
}

/** Radiance of the surroundings where houses hide the sky: partly sunlit, partly in shade. */
export function wallLight({ sun, sunDir, skyIrradiance }, exposure) {
  const direct = 0.22 * Math.max(0.25, sunDir[1]);
  return TOWN_ALBEDO.map((a, c) => ((a * (sun[c] * direct + skyIrradiance[c] * 0.5)) / Math.PI) * exposure);
}

/**
 * The sky table followed by blurred copies, one per mip level: level k is what a surface of roughness k / 5 mirrors.
 * @param {import('./atmosphere.js').Daylight} daylight
 * @returns {Array<{width: number, height: number, data: Float32Array}>}
 */
export function skyLevels({ sky }) {
  const levels = [{ width: SKY_WIDTH, height: SKY_HEIGHT, data: sky }];

  // Half resolution is plenty as a source for blurring. The table holds one half of a sky that is symmetric about the sun.
  const sources = [];
  const step = 2;
  for (let j = 0; j < SKY_HEIGHT; j += step) {
    const elevation = elevationOf((j + step / 2) / SKY_HEIGHT);
    const solid = Math.sin(elevationOf((j + step) / SKY_HEIGHT)) - Math.sin(elevationOf(j / SKY_HEIGHT));
    for (let i = 0; i < SKY_WIDTH; i += step) {
      const azimuth = (Math.PI * (i + (step - 1) / 2)) / (SKY_WIDTH - 1);
      const mean = [0, 0, 0];
      for (let dj = 0; dj < step; dj++) for (let di = 0; di < step; di++) {
        const at = ((j + dj) * SKY_WIDTH + i + di) * 4;
        for (let c = 0; c < 3; c++) mean[c] += sky[at + c] / (step * step);
      }
      for (const side of [1, -1]) sources.push([Math.cos(elevation) * Math.cos(azimuth), Math.sin(elevation), side * Math.cos(elevation) * Math.sin(azimuth), solid, ...mean]);
    }
  }

  const count = Math.floor(Math.log2(Math.max(SKY_WIDTH, SKY_HEIGHT))) + 1;
  for (let k = 1; k < count; k++) {
    const width = Math.max(1, SKY_WIDTH >> k);
    const height = Math.max(1, SKY_HEIGHT >> k);
    const alpha2 = Math.min(1, k / 5) ** 4;
    const data = new Float32Array(width * height * 4);
    for (let y = 0; y < height; y++) {
      const elevation = elevationOf((y + 0.5) / height);
      for (let x = 0; x < width; x++) {
        // The inverse of skyCoord() in the shader: the first and last column of the table lie exactly on 0 and pi.
        const azimuth = Math.min(1, Math.max(0, (((x + 0.5) / width) * SKY_WIDTH - 0.5) / (SKY_WIDTH - 1))) * Math.PI;
        const r = [Math.cos(elevation) * Math.cos(azimuth), Math.sin(elevation), Math.cos(elevation) * Math.sin(azimuth)];
        const sum = [0, 0, 0];
        let weights = 0;
        for (const [sx, sy, sz, solid, cr, cg, cb] of sources) {
          const nl = r[0] * sx + r[1] * sy + r[2] * sz;
          if (nl <= 0) continue;
          // GGX lobe seen head-on: the half vector lies between r and the source.
          const nh2 = (1 + nl) / 2;
          const d = nh2 * (alpha2 - 1) + 1;
          const w = (nl * solid * alpha2) / (d * d);
          sum[0] += cr * w;
          sum[1] += cg * w;
          sum[2] += cb * w;
          weights += w;
        }
        data.set([sum[0] / weights, sum[1] / weights, sum[2] / weights, 1], (y * width + x) * 4);
      }
    }
    levels.push({ width, height, data });
  }
  return levels;
}
