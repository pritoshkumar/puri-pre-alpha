// Stands off the streets, such as the one in front of the railway station: rickshaws wait in marked bays on both sides of an
// aisle. The place says where the bays are; here is who waits in them, and how each gets to the street from there: straight out,
// round into the aisle, along that, and into the lane it leads to. Only rides use these lines.

import { Rng } from '../../shared/rng.js';
import { SPECS } from '../specs.js';
import { wrap } from './network.js';

const { abs, atan2, ceil, cos, hypot, max, min, sign, sin, tan } = Math;

const STRAIGHT = 1.1; // m that a vehicle goes ahead before it turns
const WIDEST = 5; // m, radius of that turn
const TO_STREET = 30; // m from the end of the aisle to the street, at most
const BEFORE = 8; // m: the curve into the lane begins this far before the aisle meets it,
const AFTER = 6; // and ends this far behind
const PIECE = 0.4; // m between two points of a curve

/**
 * @typedef {object} Stand
 * @property {string} [name]
 * @property {ReadonlyArray<{x: number, z: number, yaw: number, type: string, waits: boolean}>} bays x, z, yaw: the vehicle in it;
 *   waits: somebody stands there on an ordinary day
 * @property {ReadonlyArray<{x: number, z: number, r: number}>} keep circles that nobody else parks in; their middles, one after
 *   the other, are the middle of the aisle
 * @typedef {{line: Array<[number, number]>, length: number, end: {x: number, z: number, yaw: number}}} Way
 *   from the middle of a bay to a pose in the lane of a street
 */

/** Places at the kerb, in the form of roadside.js, for those who wait in the bays. @param {Stand} stand */
export function spotsIn(stand, { seed, density, tinted }) {
  const rng = new Rng(seed, 'stand', stand.name ?? '');
  return stand.bays.flatMap(({ x, z, yaw, type, waits }, bay) => {
    if (!SPECS[type]) throw new Error(`Traffic: unknown vehicle in a stand: ${type}`);
    const extra = rng.chance(density - 1);
    const steer = rng.range(-0.2, 0.2);
    if (!(waits && density > 0) && !extra) return [];
    return [{ type, seg: null, x, z, yaw: wrap(yaw), beside: true, hire: true, lean: 0, steer, stand: stand.name ?? '', bay, ...tinted(rng, type) }];
  });
}

/** A line without the points at which it hardly bends. */
const plain = (line) => line.filter(([x, z], i) => {
  if (i === 0 || i === line.length - 1) return true;
  const [[ax, az], [bx, bz]] = [line[i - 1], line[i + 1]];
  return abs(wrap(atan2(x - ax, z - az) - atan2(bx - x, bz - z))) > 0.03;
});

/** Where the aisle of a stand, prolonged at one of its ends, runs into a lane in the direction of its traffic. */
function mouthOf({ keep }, network) {
  if (keep.length < 2) return null;
  const middle = plain(keep.map(({ x, z }) => [x, z]));
  let best = null;
  for (const line of [middle, middle.slice().reverse()]) {
    const [[ax, az], [bx, bz]] = line.slice(-2);
    const yaw = atan2(bx - ax, bz - az);
    const [sn, cs] = [sin(yaw), cos(yaw)];
    for (const lanes of network.bySegment.values()) {
      for (const lane of lanes) {
        if (!lane) continue;
        const m = lane.n >> 1;
        if (hypot(lane.x[m] - bx, lane.z[m] - bz) > lane.length + TO_STREET) continue;
        let was = 0;
        for (let i = 0; i <= lane.n; i++) {
          const [dx, dz] = [lane.x[i] - bx, lane.z[i] - bz];
          const l = dx * cs - dz * sn;
          const f = dx * sn + dz * cs;
          if (was * l < 0 && f > 0 && f < (best?.f ?? TO_STREET) && cos(lane.yaw[i] - yaw) > 0.35) best = { line, yaw, f, lane, i };
          was = l;
        }
      }
    }
  }
  if (!best) return null;
  const { line, yaw, f, lane, i } = best;
  const j = min(lane.n, i + ceil(AFTER / lane.step));
  const last = line[line.length - 1];
  const begin = max(0, f - BEFORE);
  const from = [last[0] + sin(yaw) * begin, last[1] + cos(yaw) * begin];
  const end = { x: lane.x[j], z: lane.z[j], yaw: lane.yaw[j] };
  // The aisle, prolonged a little at the other end too, for bays that lie beyond the first circle.
  const [[px, pz], [qx, qz]] = line;
  const back = 6 / hypot(qx - px, qz - pz);
  return { aisle: [[px + (px - qx) * back, pz + (pz - qz) * back], ...line.slice(1, -1), from], join: bend(from, yaw, end), end };
}

/** Curve from a point and a direction to a pose, without its first point. */
function bend([x0, z0], yaw0, { x, z, yaw }) {
  const d = hypot(x - x0, z - z0);
  const h = d * 0.38;
  const p = [[x0, z0], [x0 + sin(yaw0) * h, z0 + cos(yaw0) * h], [x - sin(yaw) * h, z - cos(yaw) * h], [x, z]];
  const n = max(2, ceil(d / PIECE));
  return Array.from({ length: n }, (_, k) => {
    const t = (k + 1) / n;
    const u = 1 - t;
    const w = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
    return [0, 1].map((c) => w[0] * p[0][c] + w[1] * p[1][c] + w[2] * p[2][c] + w[3] * p[3][c]);
  });
}

/** @returns {Way | null} */
function wayFrom({ x, z, yaw }, { aisle, join, end }) {
  const [sn, cs] = [sin(yaw), cos(yaw)];
  for (let k = 0; k + 1 < aisle.length; k++) {
    // Where does it get to the aisle when it goes straight on?
    const [[ax, az], [bx, bz]] = [aisle[k], aisle[k + 1]];
    const long = hypot(bx - ax, bz - az);
    const [tx, tz] = [(bx - ax) / long, (bz - az) / long];
    const cross = sn * tz - cs * tx;
    if (abs(cross) < 0.3) continue;
    const ahead = ((ax - x) * tz - (az - z) * tx) / cross;
    const at = (x + sn * ahead - ax) * tx + (z + cs * ahead - az) * tz; // along this piece
    if (ahead < STRAIGHT + 0.5 || at < 0 || at > long) continue;
    const turn = wrap(atan2(tx, tz) - yaw);
    const half = tan(abs(turn) / 2);
    const radius = min(WIDEST, (ahead - STRAIGHT) / half);
    const cut = radius * half; // m before the aisle where the turn begins, and along it where it ends
    if (radius < 1.8 || at + cut > long) continue;
    const line = [[x, z]];
    const straight = ahead - cut;
    const n = max(3, ceil((radius * abs(turn)) / PIECE));
    for (let i = 0; i <= n; i++) {
      const a = (abs(turn) * i) / n;
      const f = straight + radius * sin(a);
      const l = sign(turn) * radius * (1 - cos(a)); // to the left
      line.push([x + sn * f + cs * l, z + cs * f - sn * l]);
    }
    line.push(...aisle.slice(k + 1), ...join);
    let length = 0;
    for (let i = 1; i < line.length; i++) length += hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
    return { line, length, end };
  }
  return null;
}

/**
 * Give everybody who waits in a bay the way to the street (`spot.way`). Who has none is not for hire.
 * @param {ReadonlyArray<Stand>} stands @param {object[]} spots @param {import('./network.js').Network} network
 * @returns {Array<{x: number, z: number, name: string, types: string[], reason: string}>} stands with somebody who cannot leave
 */
export function connect(stands, spots, network) {
  const problems = [];
  for (const stand of stands) {
    const mouth = mouthOf(stand, network);
    const stuck = [];
    for (const spot of spots) {
      if (spot.stand !== (stand.name ?? '')) continue;
      spot.way = mouth && wayFrom(spot, mouth);
      if (spot.way) continue;
      spot.hire = false;
      stuck.push(spot);
    }
    if (stuck.length) problems.push({ x: stuck[0].x, z: stuck[0].z, name: stand.name ?? '', types: stuck.map((s) => s.type), reason: mouth ? 'no-way-into-the-aisle' : 'aisle-leads-to-no-street' });
  }
  return problems;
}
