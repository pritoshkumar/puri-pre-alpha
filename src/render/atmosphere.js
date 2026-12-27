// Daylight computed from physics on the CPU: one small table that the sky, the haze, the ambient light and all
// reflections share, so they can never disagree with each other.
//
// Rayleigh and Mie scattering plus ozone absorption in a spherical atmosphere, with multiple scattering summed as a
// geometric series after Hillaire, "A Scalable and Production Ready Sky and Atmosphere Rendering Technique" (2020).
// Written from the published method; no third-party code.
//
// Units: the sun's irradiance above the atmosphere is 1 in every channel. Only ratios matter; exposure sets the level.
//
// The amount of aerosol is MODELLED. Ground measurements in Bhubaneswar, 60 km inland, ranged from 0.39 (July) to 0.96 (February)
// within a year (Mukherjee and Vinoj, Natural Hazards 102, 2020, https://doi.org/10.1007/s11069-019-03636-x, abstract read);
// 0.42 stands for a clear morning in the cool season, near the lowest of these means. How high the haze reaches is assumed as well: in
// the morning it lies low. Together: one sees about 9 km, the sky is pale and even, and shade in the open gets almost half of the light
// that the sun and the sky give together.

const R_GROUND = 6360e3;
const R_TOP = 6460e3;
const RAYLEIGH = [5.802e-6, 13.558e-6, 33.1e-6];
const OZONE = [0.65e-6, 1.881e-6, 0.085e-6];
const H_RAYLEIGH = 8000;
const SOLAR_RADIUS = 0.00465; // radians

export const SKY_WIDTH = 64;
export const SKY_HEIGHT = 96;

const T_WIDTH = 128;
const T_HEIGHT = 48;
const MS_SIZE = 16;

const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);

/** Distance from height radius r along a ray with cosine mu (to the zenith) to a sphere of radius R around the centre. */
function toSphere(r, mu, R) {
  const disc = r * r * (mu * mu - 1) + R * R;
  return disc < 0 ? -1 : -r * mu + Math.sqrt(disc);
}

const hitsGround = (r, mu) => mu < 0 && r * r * (mu * mu - 1) + R_GROUND * R_GROUND >= 0;

function distanceToGround(r, mu) {
  return -r * mu - Math.sqrt(r * r * (mu * mu - 1) + R_GROUND * R_GROUND);
}

export class Atmosphere {
  /**
   * @param {object} [options]
   * @param {number} [options.aerosolDepth]   vertical optical depth of the haze at 550 nm
   * @param {number} [options.aerosolHeight]  scale height of the haze in metres
   * @param {number} [options.asymmetry]      forward scattering of the haze, Henyey-Greenstein g
   * @param {number} [options.absorption]     share of the extinction by haze that is absorption
   * @param {number[]} [options.groundAlbedo] mean reflectance of the surroundings, linear RGB
   */
  constructor({ aerosolDepth = 0.42, aerosolHeight = 1000, asymmetry = 0.72, absorption = 0.09, groundAlbedo = [0.24, 0.21, 0.17] } = {}) {
    this.hMie = aerosolHeight;
    this.g = asymmetry;
    this.groundAlbedo = groundAlbedo;
    /** Extinction and scattering coefficients of the haze at the ground, per metre. Haze is slightly blue-dependent. */
    const extinction = [0.8, 1, 1.24].map((k) => (k * aerosolDepth) / aerosolHeight);
    this.mieExtinction = extinction;
    this.mieScattering = extinction.map((k) => k * (1 - absorption));
    this.#buildTransmittance();
    this.#buildMultipleScattering();
  }

  /** Extinction coefficient at the ground, per metre and channel: what makes distant buildings fade. */
  get groundExtinction() {
    return this.mieExtinction.map((m, c) => m + RAYLEIGH[c]);
  }

  // --- transmittance to the top of the atmosphere ------------------------------------------------------------------

  #buildTransmittance() {
    const table = new Float64Array(T_WIDTH * T_HEIGHT * 3);
    for (let j = 0; j < T_HEIGHT; j++) {
      // Squared spacing: most of the air is near the ground.
      const h = (R_TOP - R_GROUND) * ((j / (T_HEIGHT - 1)) ** 2) * 0.999 + 1;
      const r = R_GROUND + h;
      for (let i = 0; i < T_WIDTH; i++) {
        const mu = muOf(i / (T_WIDTH - 1));
        const length = Math.max(0, toSphere(r, mu, R_TOP));
        const steps = 48;
        const sum = [0, 0, 0];
        for (let s = 0; s < steps; s++) {
          // Quadratic step size towards the start, where the density changes fastest.
          const t0 = length * (s / steps) ** 2;
          const t1 = length * ((s + 1) / steps) ** 2;
          const t = (t0 + t1) / 2;
          const hs = Math.max(0, Math.sqrt(r * r + t * t + 2 * r * mu * t) - R_GROUND);
          const dR = Math.exp(-hs / H_RAYLEIGH);
          const dM = Math.exp(-hs / this.hMie);
          const dO = Math.max(0, 1 - Math.abs(hs - 25000) / 15000);
          for (let c = 0; c < 3; c++) sum[c] += (RAYLEIGH[c] * dR + this.mieExtinction[c] * dM + OZONE[c] * dO) * (t1 - t0);
        }
        for (let c = 0; c < 3; c++) table[(j * T_WIDTH + i) * 3 + c] = Math.exp(-sum[c]);
      }
    }
    this.transmittance = table;
  }

  /** Share of sunlight arriving at height radius r from a sun with zenith cosine mu, including the solar disc's setting. */
  #sunlight(r, mu, out) {
    const horizon = -Math.sqrt(Math.max(0, 1 - (R_GROUND / r) ** 2));
    const seen = clamp((mu - horizon) / (2 * SOLAR_RADIUS) + 0.5, 0, 1);
    if (seen === 0) {
      out[0] = out[1] = out[2] = 0;
      return out;
    }
    const v = Math.sqrt(clamp((r - R_GROUND - 1) / ((R_TOP - R_GROUND) * 0.999), 0, 1)) * (T_HEIGHT - 1);
    const u = clamp(uOf(mu), 0, 1) * (T_WIDTH - 1);
    const j = Math.min(T_HEIGHT - 2, Math.floor(v));
    const i = Math.min(T_WIDTH - 2, Math.floor(u));
    const fv = v - j;
    const fu = u - i;
    const t = this.transmittance;
    const k = (j * T_WIDTH + i) * 3;
    const k1 = k + T_WIDTH * 3;
    for (let c = 0; c < 3; c++) {
      const a = t[k + c] + (t[k + 3 + c] - t[k + c]) * fu;
      const b = t[k1 + c] + (t[k1 + 3 + c] - t[k1 + c]) * fu;
      out[c] = (a + (b - a) * fv) * seen;
    }
    return out;
  }

  // --- multiple scattering --------------------------------------------------------------------------------------------

  #buildMultipleScattering() {
    const table = new Float64Array(MS_SIZE * MS_SIZE * 3);
    const directions = [];
    const count = 48;
    for (let k = 0; k < count; k++) {
      const y = 1 - (2 * k + 1) / count;
      const s = Math.sqrt(1 - y * y);
      const a = k * Math.PI * (3 - Math.sqrt(5));
      directions.push([s * Math.cos(a), y, s * Math.sin(a)]);
    }
    const sun = [0, 0, 0];
    for (let j = 0; j < MS_SIZE; j++) {
      const r = R_GROUND + 10 + (R_TOP - R_GROUND - 20) * (j / (MS_SIZE - 1)) ** 2;
      for (let i = 0; i < MS_SIZE; i++) {
        const muS = -0.3 + (1.3 * i) / (MS_SIZE - 1);
        const sinS = Math.sqrt(1 - Math.min(1, muS * muS));
        const second = [0, 0, 0];
        const factor = [0, 0, 0];
        for (const [dx, dy, dz] of directions) {
          const ground = hitsGround(r, dy);
          const length = ground ? distanceToGround(r, dy) : toSphere(r, dy, R_TOP);
          const steps = 16;
          const through = [1, 1, 1];
          for (let s = 0; s < steps; s++) {
            const t0 = length * (s / steps) ** 2;
            const t1 = length * ((s + 1) / steps) ** 2;
            const t = (t0 + t1) / 2;
            const x = dx * t;
            const y = r + dy * t;
            const z = dz * t;
            const rs = Math.hypot(x, y, z);
            const hs = Math.max(0, rs - R_GROUND);
            const dR = Math.exp(-hs / H_RAYLEIGH);
            const dM = Math.exp(-hs / this.hMie);
            const dO = Math.max(0, 1 - Math.abs(hs - 25000) / 15000);
            this.#sunlight(rs, (x * sinS + y * muS) / rs, sun);
            for (let c = 0; c < 3; c++) {
              const scattering = RAYLEIGH[c] * dR + this.mieScattering[c] * dM;
              const extinction = RAYLEIGH[c] * dR + this.mieExtinction[c] * dM + OZONE[c] * dO;
              const kept = Math.exp(-extinction * (t1 - t0));
              const inside = extinction > 0 ? (through[c] * (1 - kept)) / extinction : 0;
              second[c] += (inside * scattering * sun[c]) / (4 * Math.PI) / count;
              factor[c] += (inside * scattering) / count;
              through[c] *= kept;
            }
          }
          if (ground) {
            const x = dx * length;
            const y = r + dy * length;
            const mu = (x * sinS + y * muS) / R_GROUND;
            this.#sunlight(R_GROUND + 1, mu, sun);
            for (let c = 0; c < 3; c++) second[c] += (through[c] * sun[c] * Math.max(0, mu) * this.groundAlbedo[c]) / Math.PI / count;
          }
        }
        for (let c = 0; c < 3; c++) table[(j * MS_SIZE + i) * 3 + c] = second[c] / (1 - factor[c]);
      }
    }
    this.multiple = table;
  }

  #multipleAt(r, muS, out) {
    const v = Math.sqrt(clamp((r - R_GROUND - 10) / (R_TOP - R_GROUND - 20), 0, 1)) * (MS_SIZE - 1);
    const u = clamp((muS + 0.3) / 1.3, 0, 1) * (MS_SIZE - 1);
    const j = Math.min(MS_SIZE - 2, Math.floor(v));
    const i = Math.min(MS_SIZE - 2, Math.floor(u));
    const fv = v - j;
    const fu = u - i;
    const t = this.multiple;
    const k = (j * MS_SIZE + i) * 3;
    const k1 = k + MS_SIZE * 3;
    for (let c = 0; c < 3; c++) {
      const a = t[k + c] + (t[k + 3 + c] - t[k + c]) * fu;
      const b = t[k1 + c] + (t[k1 + 3 + c] - t[k1 + c]) * fu;
      out[c] = a + (b - a) * fv;
    }
    return out;
  }

  // --- what one sees --------------------------------------------------------------------------------------------------

  /**
   * Radiance of the sky seen from the ground, without the solar disc.
   * @param {[number, number, number]} dir unit vector, y up, not below the horizon
   * @param {[number, number, number]} sunDir
   */
  skyRadiance(dir, sunDir, steps = 28) {
    const r = R_GROUND + 2;
    const mu = Math.max(dir[1], 0);
    const length = toSphere(r, mu, R_TOP);
    const cosine = dir[0] * sunDir[0] + dir[1] * sunDir[1] + dir[2] * sunDir[2];
    const phaseR = (3 / (16 * Math.PI)) * (1 + cosine * cosine);
    const { g } = this;
    const phaseM = (1 - g * g) / (4 * Math.PI * (1 + g * g - 2 * g * cosine) ** 1.5);
    const through = [1, 1, 1];
    const out = [0, 0, 0];
    const sun = [0, 0, 0];
    const again = [0, 0, 0];
    for (let s = 0; s < steps; s++) {
      const t0 = length * (s / steps) ** 2.5;
      const t1 = length * ((s + 1) / steps) ** 2.5;
      const t = (t0 + t1) / 2;
      const x = dir[0] * t;
      const y = r + mu * t;
      const z = dir[2] * t;
      const rs = Math.hypot(x, y, z);
      const hs = Math.max(0, rs - R_GROUND);
      const dR = Math.exp(-hs / H_RAYLEIGH);
      const dM = Math.exp(-hs / this.hMie);
      const dO = Math.max(0, 1 - Math.abs(hs - 25000) / 15000);
      const muS = (x * sunDir[0] + y * sunDir[1] + z * sunDir[2]) / rs;
      this.#sunlight(rs, muS, sun);
      this.#multipleAt(rs, muS, again);
      for (let c = 0; c < 3; c++) {
        const scatterR = RAYLEIGH[c] * dR;
        const scatterM = this.mieScattering[c] * dM;
        const extinction = scatterR + this.mieExtinction[c] * dM + OZONE[c] * dO;
        const kept = Math.exp(-extinction * (t1 - t0));
        const source = (scatterR * phaseR + scatterM * phaseM) * sun[c] + (scatterR + scatterM) * again[c];
        out[c] += extinction > 0 ? (through[c] * source * (1 - kept)) / extinction : 0;
        through[c] *= kept;
      }
    }
    return out;
  }

  /** Irradiance of direct sunlight on a plane facing the sun at street level. */
  sunIrradiance(sunDir) {
    return [...this.#sunlight(R_GROUND + 2, sunDir[1], [0, 0, 0])];
  }

  /**
   * Everything the renderer needs for one position of the sun.
   * @returns {Daylight}
   */
  daylight(sunDir) {
    const sky = new Float32Array(SKY_WIDTH * SKY_HEIGHT * 4);
    const sun = this.sunIrradiance(sunDir);
    const flat = Math.hypot(sunDir[0], sunDir[2]) || 1;
    // Horizontal axes: towards the sun, and to its left. The sky is symmetric about the first.
    const ax = sunDir[0] / flat;
    const az = sunDir[2] / flat;
    const first = SKY_HEIGHT / 2; // rows from here on lie above the horizon
    for (let j = first; j < SKY_HEIGHT; j++) {
      const elevation = elevationOf((j + 0.5) / SKY_HEIGHT);
      for (let i = 0; i < SKY_WIDTH; i++) {
        const azimuth = (Math.PI * i) / (SKY_WIDTH - 1);
        const c = Math.cos(elevation);
        const a = c * Math.cos(azimuth);
        const b = c * Math.sin(azimuth);
        const L = this.skyRadiance([ax * a - az * b, Math.sin(elevation), az * a + ax * b], sunDir);
        sky.set([L[0], L[1], L[2], 1], (j * SKY_WIDTH + i) * 4);
      }
    }

    // Light falling on level ground, then what the ground throws back: the lower half of the table.
    const fromSky = [0, 0, 0];
    eachRow(first, SKY_HEIGHT, (j, elevation, solidAngle) => {
      for (let i = 0; i < SKY_WIDTH; i++) {
        const weight = solidAngle * azimuthWeight(i) * Math.sin(elevation);
        for (let c = 0; c < 3; c++) fromSky[c] += sky[(j * SKY_WIDTH + i) * 4 + c] * weight;
      }
    });
    const level = fromSky.map((e, c) => e + sun[c] * Math.max(0, sunDir[1]));
    const ground = level.map((e, c) => (e * this.groundAlbedo[c]) / Math.PI);
    for (let j = 0; j < first; j++) {
      // Just below the horizon one looks at distant ground through a lot of haze.
      const haze = Math.exp(elevationOf((j + 0.5) / SKY_HEIGHT) * 18);
      for (let i = 0; i < SKY_WIDTH; i++) {
        const horizon = (first * SKY_WIDTH + i) * 4;
        for (let c = 0; c < 3; c++) sky[(j * SKY_WIDTH + i) * 4 + c] = ground[c] + (sky[horizon + c] - ground[c]) * haze;
        sky[(j * SKY_WIDTH + i) * 4 + 3] = 1;
      }
    }
    return {
      sky,
      sun,
      sunDir: [...sunDir],
      axis: [ax, az],
      skyIrradiance: fromSky,
      levelIrradiance: level,
      groundRadiance: ground,
      harmonics: project(sky, ax, az),
      extinction: this.groundExtinction,
    };
  }
}

/**
 * @typedef {object} Daylight
 * @property {Float32Array} sky       SKY_WIDTH x SKY_HEIGHT RGBA radiance; column = azimuth away from the sun (0..pi, first
 *   and last column exactly on 0 and pi), row = elevation, see rowOf()
 * @property {number[]} sun           irradiance of direct sunlight on a plane facing the sun
 * @property {number[]} sunDir
 * @property {number[]} axis          horizontal unit vector [x, z] towards the sun
 * @property {number[]} skyIrradiance on level ground
 * @property {number[]} levelIrradiance sun and sky together on level ground
 * @property {number[]} groundRadiance
 * @property {Float32Array} harmonics 9 RGB coefficients; see irradianceAt()
 * @property {number[]} extinction    of the air at ground level, per metre
 */

// Transmittance table: finer spacing around the horizon, where the path length explodes.
function muOf(u) {
  const s = 2 * u - 1;
  return Math.sign(s) * s * s;
}
function uOf(mu) {
  return 0.5 + 0.5 * Math.sign(mu) * Math.sqrt(Math.abs(mu));
}

/** Table row (0..1) of an elevation in radians and back: square-root spacing, dense at the horizon. Also in the shaders. */
export const rowOf = (elevation) => 0.5 + 0.5 * Math.sign(elevation) * Math.sqrt(Math.abs(elevation) / (Math.PI / 2));
export function elevationOf(row) {
  const s = 2 * row - 1;
  return Math.sign(s) * s * s * (Math.PI / 2);
}

/** Call fn(j, elevation, solid angle of the whole ring) for a range of rows. */
function eachRow(from, to, fn) {
  for (let j = from; j < to; j++) {
    const lo = elevationOf(j / SKY_HEIGHT);
    const hi = elevationOf((j + 1) / SKY_HEIGHT);
    fn(j, elevationOf((j + 0.5) / SKY_HEIGHT), 2 * Math.PI * (Math.sin(hi) - Math.sin(lo)));
  }
}

/** Share of a full turn that one column stands for (trapezoid rule, both halves of the symmetric sky together). */
const azimuthWeight = (i) => (i === 0 || i === SKY_WIDTH - 1 ? 0.5 : 1) / (SKY_WIDTH - 1);

/** Constant factors of the nine functions in harmonicBasis(). */
export const HARMONIC_FACTORS = Object.freeze([0.282095, 0.488603, 0.488603, 0.488603, 1.092548, 1.092548, 0.315392, 1.092548, 0.546274]);
/** Real spherical harmonics up to second order, with y (up) as the polar axis. */
export function harmonicBasis(x, y, z) {
  return [
    HARMONIC_FACTORS[0],
    HARMONIC_FACTORS[1] * x,
    HARMONIC_FACTORS[2] * y,
    HARMONIC_FACTORS[3] * z,
    HARMONIC_FACTORS[4] * x * z,
    HARMONIC_FACTORS[5] * z * y,
    HARMONIC_FACTORS[6] * (3 * y * y - 1),
    HARMONIC_FACTORS[7] * x * y,
    HARMONIC_FACTORS[8] * (x * x - z * z),
  ];
}

/** Coefficients of irradiance / pi as a function of the surface normal: multiply the result with the albedo. */
function project(sky, ax, az) {
  const out = new Float64Array(27);
  eachRow(0, SKY_HEIGHT, (j, elevation, solidAngle) => {
    const y = Math.sin(elevation);
    const c = Math.cos(elevation);
    for (let i = 0; i < SKY_WIDTH; i++) {
      const azimuth = (Math.PI * i) / (SKY_WIDTH - 1);
      const weight = (solidAngle * azimuthWeight(i)) / 2;
      const k = (j * SKY_WIDTH + i) * 4;
      for (const side of [1, -1]) {
        const a = c * Math.cos(azimuth);
        const b = c * Math.sin(azimuth) * side;
        const basis = harmonicBasis(ax * a - az * b, y, az * a + ax * b);
        for (let n = 0; n < 9; n++) for (let ch = 0; ch < 3; ch++) out[n * 3 + ch] += sky[k + ch] * basis[n] * weight;
      }
    }
  });
  // Convolution with the cosine lobe, divided by pi.
  const lobe = [1, 2 / 3, 2 / 3, 2 / 3, 1 / 4, 1 / 4, 1 / 4, 1 / 4, 1 / 4];
  return Float32Array.from(out, (v, n) => v * lobe[Math.floor(n / 3)]);
}

/** Irradiance / pi on a surface with the given unit normal. The shaders do the same sum. */
export function irradianceAt(harmonics, x, y, z) {
  const basis = harmonicBasis(x, y, z);
  return [0, 1, 2].map((c) => basis.reduce((sum, b, n) => sum + b * harmonics[n * 3 + c], 0));
}

/** Bilinear lookup in the table, as the shaders do it. */
export function lookUpSky({ sky, axis }, x, y, z) {
  const flat = Math.hypot(x, z) || 1;
  const azimuth = Math.acos(clamp((x * axis[0] + z * axis[1]) / flat, -1, 1));
  const u = (azimuth / Math.PI) * (SKY_WIDTH - 1);
  const v = clamp(rowOf(Math.asin(clamp(y, -1, 1))) * SKY_HEIGHT - 0.5, 0, SKY_HEIGHT - 1);
  const i = Math.min(SKY_WIDTH - 2, Math.floor(u));
  const j = Math.min(SKY_HEIGHT - 2, Math.floor(v));
  const fu = u - i;
  const fv = v - j;
  const at = (a, b, c) => sky[(b * SKY_WIDTH + a) * 4 + c];
  return [0, 1, 2].map((c) => (at(i, j, c) * (1 - fu) + at(i + 1, j, c) * fu) * (1 - fv) + (at(i, j + 1, c) * (1 - fu) + at(i + 1, j + 1, c) * fu) * fv);
}
