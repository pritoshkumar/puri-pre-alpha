// Where the sun really stands over Puri at a given moment (Meeus / NOAA low-precision series, good to about 0.02 degrees).
// The light direction in the simulation is therefore a computed fact, not a mood.

import { WORLD } from '../shared/world_config.js';

const RAD = Math.PI / 180;

/** Indian Standard Time is UTC+5:30 all year. */
export const IST_OFFSET_MINUTES = 330;

/** Milliseconds since 1970 of a local (IST) date and clock time. month: 1..12 */
export const istToUtcMs = (year, month, day, hours) => Date.UTC(year, month - 1, day) + (hours * 60 - IST_OFFSET_MINUTES) * 60000;

/** When the simulation takes place: a winter morning, a quarter past nine. The one place where that is decided. */
export const START_TIME = istToUtcMs(2026, 12, 24, 9.25);

/**
 * @param {number} utcMs
 * @returns {{azimuth: number, elevation: number, dir: [number, number, number]}} azimuth in radians clockwise from north;
 *   geometric elevation in radians; dir: unit vector towards the sun in world axes (x east, y up, z south)
 */
export function sunPosition(utcMs, { lat, lon } = WORLD.origin) {
  const days = utcMs / 86400000;
  const t = (days + 2440587.5 - 2451545) / 36525;
  const l0 = (280.46646 + t * (36000.76983 + 0.0003032 * t)) * RAD;
  const m = (357.52911 + t * (35999.05029 - 0.0001537 * t)) * RAD;
  const e = 0.016708634 - t * (0.000042037 + 0.0000001267 * t);
  const centre =
    Math.sin(m) * (1.914602 - t * (0.004817 + 0.000014 * t)) + Math.sin(2 * m) * (0.019993 - 0.000101 * t) + Math.sin(3 * m) * 0.000289;
  const node = (125.04 - 1934.136 * t) * RAD;
  const longitude = l0 + (centre - 0.00569 - 0.00478 * Math.sin(node)) * RAD;
  const obliquity = (23 + (26 + (21.448 - t * (46.815 + t * (0.00059 - 0.001813 * t))) / 60) / 60 + 0.00256 * Math.cos(node)) * RAD;
  const declination = Math.asin(Math.sin(obliquity) * Math.sin(longitude));

  const y = Math.tan(obliquity / 2) ** 2;
  const equationOfTime = // minutes
    (4 / RAD) *
    (y * Math.sin(2 * l0) - 2 * e * Math.sin(m) + 4 * e * y * Math.sin(m) * Math.cos(2 * l0) - 0.5 * y * y * Math.sin(4 * l0) - 1.25 * e * e * Math.sin(2 * m));
  const minutes = (days - Math.floor(days)) * 1440;
  const hourAngle = ((minutes + equationOfTime + 4 * lon) / 4 - 180) * RAD;

  // Unit vector in local axes: east, north, up.
  const phi = lat * RAD;
  const east = -Math.cos(declination) * Math.sin(hourAngle);
  const north = Math.sin(declination) * Math.cos(phi) - Math.cos(declination) * Math.cos(hourAngle) * Math.sin(phi);
  const up = Math.sin(declination) * Math.sin(phi) + Math.cos(declination) * Math.cos(hourAngle) * Math.cos(phi);
  return {
    azimuth: (Math.atan2(east, north) + 2 * Math.PI) % (2 * Math.PI),
    elevation: Math.asin(Math.min(1, Math.max(-1, up))),
    dir: [east, up, -north],
  };
}
