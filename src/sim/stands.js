// Two-wheelers the player may borrow. MODELLED: no parking place or rental shop in Puri was sourced, so these are a
// convenience of the simulation and are called that in the interface. Each stands at a place that the parking rules of the
// mobility module accept, searched for along real streets as soon as the ground there is known: in a gap of a row of parked
// vehicles or beside the carriageway, never where vehicles drive, which would wait behind it for ever.

import { MODES } from '../mobility/index.js';

/** @type {Array<{id: string, mode: 'bicycle' | 'scooter' | 'motorcycle', near: string | [number, number]}>} near: landmark id or world position */
export const STANDS = Object.freeze([
  { id: 'market-bicycle', mode: 'bicycle', near: [440, -292] },
  { id: 'market-scooter', mode: 'scooter', near: [470, -325] },
  { id: 'market-motorcycle', mode: 'motorcycle', near: [500, -352] },
  { id: 'gundicha-bicycle', mode: 'bicycle', near: 'gundicha-gate' },
  { id: 'gundicha-scooter', mode: 'scooter', near: 'gundicha-gate' },
  { id: 'station-bicycle', mode: 'bicycle', near: 'puri-station' },
  { id: 'station-scooter', mode: 'scooter', near: 'puri-station' },
  { id: 'swargadwar-bicycle', mode: 'bicycle', near: 'swargadwar' },
  { id: 'swargadwar-scooter', mode: 'scooter', near: 'swargadwar' },
  { id: 'lighthouse-bicycle', mode: 'bicycle', near: 'puri-lighthouse' },
]);

const NEAR = 110; // metres from the player at which a stand is looked at
const TRIES = 6; // per frame
const REACH = 160; // metres along streets around the anchor
const OFFSETS = [0.5, -0.5, -0.85]; // metres from the edge of the carriageway to the middle: beside it, or at the kerb

const boxOf = (xs, zs) => [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)];
const apart = (a, b, by) => a[0] > b[2] + by || b[0] > a[2] + by || a[1] > b[3] + by || b[1] > a[3] + by;

/** Would something of this half width at a place reach into the room that the vehicles of a lane use? */
function inTheWay(lane, { x, z }, half) {
  for (let i = 0; i <= lane.n; i++) {
    const [dx, dz] = [x - lane.x[i], z - lane.z[i]];
    if (Math.abs(dx) > 14 || Math.abs(dz) > 14) continue;
    const [c, s] = [Math.cos(lane.yaw[i]), Math.sin(lane.yaw[i])];
    if (Math.abs(s * dx + c * dz) > lane.step + 1) continue;
    const e = c * dx - s * dz; // to the left of the line
    if (e - half < lane.roomL[i] - 0.05 && e + half > -(lane.oneway ? lane.roomR[i] : lane.off[i])) return true;
  }
  return false;
}

export class Stands {
  /**
   * @param {{segments: object[]}} roads
   * @param {Array<{id: string, x: number, z: number}>} landmarks
   * @param {typeof STANDS} [list]
   * @param {ReadonlyArray<{x: number, z: number, r: number}>} [keep] where others need the room
   * @param {ReadonlyArray<import('../traffic/sim/network.js').Track>} [lanes] where vehicles drive
   */
  constructor(roads, landmarks, list = STANDS, keep = [], lanes = []) {
    const marks = new Map(landmarks.map((l) => [l.id, [l.x, l.z]]));
    this.open = list.flatMap(({ id, mode, near }) => {
      const at = typeof near === 'string' ? marks.get(near) : near;
      return at ? [{ id, mode, at, search: null, places: null, why: new Map() }] : [];
    });
    const lanesOf = Map.groupBy(lanes, (l) => l.seg);
    /** Streets one can stand at, with the box they lie in. */
    this.streets = roads.segments.filter((s) => !(s.steps || s.foot === false || s.bridge || s.tunnel))
      .map((seg) => ({ seg, box: boxOf(seg.line.map((p) => p[0]), seg.line.map((p) => p[1])), lanes: lanesOf.get(seg) ?? [] }));
    this.keep = keep;
    /** Stands without a single legal place, with the reason met most often. For reports. @type {Array<{id: string, reason: string}>} */
    this.failed = [];
  }

  /** Looks along one street after the other, a few places at a time, and leaves poses beside them in `stand.places`, nearest first. */
  *#search(stand) {
    const [x, z] = stand.at;
    const half = MODES[stand.mode].body.width / 2;
    const here = [x, z, x, z];
    const streets = this.streets.filter((s) => !apart(s.box, here, REACH));
    const out = [];
    let seen = 0;
    for (const { seg, box } of streets) {
      yield;
      const lanes = streets.flatMap((s) => (apart(s.box, box, 14) ? [] : s.lanes));
      for (let i = 1; i < seg.line.length; i++) {
        const [a, b] = [seg.line[i - 1], seg.line[i]];
        const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
        for (let s = 1; s < length; s += 2.5) {
          const [px, pz] = [a[0] + ((b[0] - a[0]) * s) / length, a[1] + ((b[1] - a[1]) * s) / length];
          if (Math.hypot(px - x, pz - z) > REACH) continue;
          if (++seen % 10 === 0) yield;
          for (const dir of seg.oneway ? [seg.oneway] : [1, -1]) {
            // Vehicles keep left, so their kerb is on the left: left of (dx, dz) is (dz, -dx).
            const [dx, dz] = [((b[0] - a[0]) / length) * dir, ((b[1] - a[1]) / length) * dir];
            for (const more of OFFSETS) {
              const off = seg.width / 2 + more;
              const place = { x: px + dz * off, z: pz - dx * off, yaw: Math.atan2(dx, dz) };
              if (this.keep.some((k) => Math.hypot(k.x - place.x, k.z - place.z) < k.r + 1)) continue;
              if (lanes.some((lane) => inTheWay(lane, place, half))) continue;
              out.push({ ...place, d: Math.hypot(place.x - x, place.z - z) });
            }
          }
        }
      }
    }
    yield;
    stand.places = out.sort((p, q) => p.d - q.d);
  }

  /**
   * Once per frame.
   * @param {number} x @param {number} z player
   * @param {import('../mobility/mobility.js').Mobility} mobility
   */
  update(x, z, mobility) {
    let tries = TRIES;
    for (let i = this.open.length - 1; i >= 0 && tries > 0; i--) {
      const stand = this.open[i];
      if (Math.hypot(stand.at[0] - x, stand.at[1] - z) > NEAR) continue;
      if (!stand.places) {
        (stand.search ??= this.#search(stand)).next();
        return; // that is enough for one frame
      }
      while (tries-- > 0) {
        const place = stand.places.shift();
        if (!place) {
          this.failed.push({ id: stand.id, reason: [...stand.why].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'no street' });
          this.open.splice(i, 1);
          break;
        }
        const { ok, reason } = mobility.addBike(stand.id, stand.mode, place);
        if (ok) {
          this.open.splice(i, 1);
          break;
        }
        if (reason === 'ground-not-loaded') {
          stand.places.unshift(place); // try again when the street has arrived
          break;
        }
        stand.why.set(reason, (stand.why.get(reason) ?? 0) + 1);
      }
    }
  }
}
