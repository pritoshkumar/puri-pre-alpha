// Who is at home in the lanes: people before their doors, on their verandahs and at the gates of their yards.
//
// Whoever passes through a lane is planned like everybody else (places.js, plan.js). These here live there: somebody sweeps
// before the door, washes in a tub, sits on a chair in the open or on the verandah, neighbours talk, children sit together on
// the ground. Each stretch of lane has one such scene at most, always the same one, for as long as the player is near.
//
// MODELLED: in photographs of lanes in Indian towns about half of the people in sight do not walk. Everybody here does the work
// of his own house, men and women alike; nobody is shown as somebody's servant or as a sweeper by trade.

import { Rng } from '../shared/rng.js';
import { CAST, CHARACTERS } from './cast.js';
import { DEG, lerp, span } from './mathx.js';
import { KIND } from './places.js';

/** Metres from the player within which people are at home; beyond a little more they are taken away again. */
export const HOME = 110;
/** The list of them is made anew when he has walked this far. */
const AGAIN = 9;
/** Of the stretches of ten metres: how many have somebody at home, in lanes, ordinary streets and lanes of busy quarters. */
const LIVELY = { [KIND.LANE]: 0.52, [KIND.STREET]: 0.2, [KIND.TEMPLE]: 0.25, [KIND.MARKET]: 0.2 };
const LANES = new Set(['residential', 'service', 'living_street']);
/** Nobody is at home so close to the cremation ground. */
const QUIET = 90;
/** Metres between the middle of a body and the carriageway, at least; for whoever sits with the back to the house a little less. */
const KERB = 0.66;
const SEAT = 0.4;
/** Knee height: a verandah counts as the front of a house. */
const KNEE = 0.3;
const FRONT = Object.freeze({ ground: false, ignore: (tag) => !/^(building|verandah|steps|plot:(?!post))/.test(tag) });
/** From the feet to the middle of the seat of a chair (poses.js, SEAT), and from the feet to the edge of a verandah. */
const CHAIR = 0.32;
const EDGE = 0.15;

const residents = (test) => CHARACTERS.filter((n) => CAST[n].parts.includes('resident') && test(CAST[n])).map((n) => [n, CAST[n].weight * (CAST[n].age > 60 || n === 'man_lungi' ? 2.5 : 1)]);
const free = (c) => c.manner === 'plain' && c.name !== 'man_tee'; // whose rucksack is part of the figure
const grown = (c) => c.rig === 'man' || c.rig === 'woman';
const WHO = {
  works: residents((c) => free(c) && grown(c)),
  washes: residents((c) => free(c) && (grown(c) || c.rig === 'elder_woman')),
  sits: residents((c) => free(c) || c.manner === 'stick'),
  squats: residents((c) => free(c) && c.rig === 'man'),
  talks: residents((c) => c.name !== 'man_tee' && c.manner !== 'load'),
  plays: [['boy', 3], ['girl', 3], ['small_boy', 2]],
};

const TUB = { name: 'thing_basin', ahead: 0.47, wide: 0.42, deep: 0.42, high: 0.15 };
const SEATED = { who: 'sits', acts: ['sit', 'sit', 'sit_talk'], lays: { name: 'thing_chair', ahead: -CHAIR, wide: 0.42, deep: 0.46, high: 0.44 } };

/**
 * What goes on before a house. share: how often, where there is room for it; deep: metres between the house and the carriageway that
 * it takes; people: metres to the left and out from the front as somebody sees it who comes out of the house, and how many degrees
 * he looks to the left. `acts`: what they do; without it they stand and talk. `one way`: does not work the other way round.
 */
const SCENES = [
  { share: 15, deep: 1.2, oneWay: true, people: [{ who: 'works', at: [0, 0.52], turn: 92, manner: 'broom', acts: ['sweep', 'sweep', 'sweep', 'idle'] }] },
  { share: 13, deep: 1.2, people: [{ who: 'washes', at: [0, 0.5], turn: 80, acts: ['vend_ground'], low: true, lays: TUB }] },
  { share: 9, deep: 1.35, people: [{ ...SEATED, at: [0, 0.68], turn: 0 }] },
  { share: 7, deep: 1.4, people: [{ ...SEATED, at: [0, 0.68], turn: 22 }, { ...SEATED, at: [0.8, 0.72], turn: -26 }] },
  { share: 6, deep: 1.4, people: [{ ...SEATED, at: [0, 0.68], turn: 24 }, { who: 'talks', at: [0.85, 0.72], turn: -62 }] },
  { share: 16, deep: 1.12, people: [{ who: 'talks', at: [-0.36, 0.44], turn: 48 }, { who: 'talks', at: [0.37, 0.46], turn: -50 }] },
  { share: 9, deep: 1.85, people: [{ who: 'talks', at: [0, 0.44], turn: 4 }, { who: 'talks', at: [0.12, 1.17], turn: 178 }] },
  { share: 9, deep: 1.85, people: [{ who: 'talks', at: [-0.42, 0.44], turn: 36 }, { who: 'talks', at: [0.36, 0.44], turn: -34 }, { who: 'talks', at: [-0.02, 1.13], turn: 176 }] },
  { share: 6, deep: 1.2, people: [{ who: 'plays', at: [-0.42, 0.5], turn: 82, acts: ['ground'], low: true }, { who: 'plays', at: [0.42, 0.52], turn: -84, acts: ['ground'], low: true }] },
  { share: 6, deep: 2.1, people: [{ who: 'plays', at: [-0.5, 0.62], turn: 60, acts: ['ground'], low: true }, { who: 'plays', at: [0.5, 0.62], turn: -62, acts: ['ground'], low: true }, { who: 'plays', at: [0.02, 1.4], turn: 180, acts: ['ground'], low: true }] },
  { share: 6, deep: 1.12, people: [{ who: 'squats', at: [0, 0.46], turn: 8, acts: ['squat'], low: true }] },
  { share: 8, deep: 1.1, people: [{ who: 'talks', at: [0, 0.44], turn: 0 }] },
];
/** Where there is a verandah: how often somebody sits on it, and how many of them, metres apart. */
const PERCHES = 0.7;
const PERCHED = [[1, 5], [2, 5], [3, 2]];
const APART = 0.74;

export class Doorsteps {
  /** @param {import('./crowd.js').Crowd} crowd */
  constructor(crowd) {
    this.crowd = crowd;
    /** By piece of way. @type {Map<number, any>} */
    this.known = new Map();
    this.list = [];
    this.x = NaN;
    this.z = NaN;
  }

  /** The scenes around the player, the nearest first. */
  around(x, z) {
    if (span(x - this.x, z - this.z) < AGAIN) return this.list;
    [this.x, this.z] = [x, z];
    const { places, nav, seed } = this.crowd;
    const near = [];
    places.around(x, z, HOME + AGAIN, (p, d) => {
      let post = this.known.get(p.index);
      if (post === undefined) {
        const e = nav.edges[p.edge];
        const rng = new Rng(seed, 'home', e.id, p.index);
        const here = e.kind === 'street' && !places.open[p.edge] && !places.grand[p.edge] && places.drives[p.edge] > 0 && (p.kind === KIND.STREET || LANES.has(e.seg?.cls)) && rng.chance(LIVELY[p.kind] ?? 0);
        post = here && places.quietDistance(p.x, p.z) > QUIET ? { home: true, piece: p, side: rng.chance(0.5) ? 1 : -1, x: p.x, z: p.z, rng, group: null, failed: 0, bad: false, again: 0 } : null;
        this.known.set(p.index, post);
      }
      if (post) near.push([d, post]);
    });
    this.list = near.sort((a, b) => a[0] - b[0]).map(([, post]) => post);
    return this.list;
  }

  /**
   * Who is there and where, if there is room at present.
   * @param {(x: number, z: number, y: number, low: boolean) => number} stands height of the ground where somebody can be, or NaN
   * @returns {{y: number, people: Array<{name: string, manner: string, x: number, z: number, yaw: number, acts: string[] | null, low: boolean, lays: any}>} | null}
   */
  arrange(post, stands) {
    const { nav, walls, world, places } = this.crowd;
    const { piece } = post;
    const rng = post.rng.fork('scene');
    const half = places.drives[piece.edge];
    const q = { x: 0, z: 0, dx: 1, dz: 0 };
    for (let t = 0; t < 6; t++) {
      const side = t % 2 ? -post.side : post.side;
      nav.pointOnEdge(piece.edge, lerp(piece.from, piece.to, rng.range(0.1, 0.9)), q);
      const [dx, dz] = [q.dz * side, -q.dx * side];
      const y = walls.floorAt(q.x, q.z);
      if (!Number.isFinite(y)) continue;
      const front = world?.raycast?.([q.x, y + KNEE, q.z], [dx, 0, dz], half + 8, FRONT);
      if (!front || front.dist < half + 0.5) continue;
      // Straight out from the house, which need not stand along the lane.
      let [ox, oz] = [front.nx, front.nz];
      const l = span(ox, oz);
      if (l < 0.5 || (ox * dx + oz * dz) / l > -0.6) [ox, oz] = [-dx, -dz];
      else [ox, oz] = [ox / l, oz / l];
      const perched = /^(verandah|steps)/.test(front.tag) && rng.chance(PERCHES) ? this.#perched(rng, q, y, dx, dz, front.dist, stands) : null;
      if (perched) return perched;
      const room = front.dist - half;
      const able = SCENES.filter((s) => s.deep <= room).map((s) => [s, s.share]);
      if (!able.length) continue;
      const scene = rng.weighted(able);
      const turned = scene.oneWay || rng.chance(0.5) ? 1 : -1;
      const people = this.#cast(rng, scene.people);
      let ground = NaN;
      const fits = people.every((p) => {
        const [a, b] = [p.at[0] * turned + rng.range(-0.04, 0.04), p.at[1]];
        p.x = front.x + ox * b + oz * a;
        p.z = front.z + oz * b - ox * a;
        p.yaw = Math.atan2(ox, oz) + (p.turn * turned + rng.range(-9, 9)) * DEG;
        const h = places.besideRoad(p.x, p.z, KERB) < KERB ? NaN : stands(p.x, p.z, y, p.low);
        if (!Number.isFinite(h) || Math.abs(h - y) > 0.5) return false;
        ground = Number.isFinite(ground) ? ground : h;
        return true;
      });
      if (fits) return { y: ground, people };
    }
    return null;
  }

  /** On the edge of a verandah, side by side. */
  #perched(rng, q, y, dx, dz, away, stands) {
    const { walls, places } = this.crowd;
    const n = rng.weighted(PERCHED);
    const people = this.#cast(rng, new Array(n).fill({ who: 'sits', acts: ['sit'] }));
    let height = NaN;
    const first = rng.range(-0.3, 0.3);
    let ground = NaN;
    for (const [k, p] of people.entries()) {
      const a = first + (k - (n - 1) / 2) * APART;
      const [x, z] = [q.x + dx * (away - 0.9) + dz * a, q.z + dz * (away - 0.9) - dx * a];
      const edge = walls.ledge(x, z, y, dx, dz, 1.6);
      if (!edge || (k > 0 && Math.abs(edge.height - height) > 0.04)) return null;
      height = edge.height;
      const h = stands(edge.x - dx * 0.42, edge.z - dz * 0.42, y, false);
      [p.x, p.z, p.yaw] = [edge.x - dx * EDGE, edge.z - dz * EDGE, Math.atan2(-dx, -dz) + rng.range(-0.12, 0.12)];
      if (!Number.isFinite(h) || places.besideRoad(p.x, p.z, SEAT) < SEAT) return null;
      ground = Number.isFinite(ground) ? ground : h;
      p.acts = height > 0.47 ? ['sit_high'] : n > 1 ? ['sit', 'sit', 'sit_talk'] : ['sit'];
    }
    return { y: ground, people };
  }

  /** Neighbours seldom wear the same. */
  #cast(rng, parts) {
    const names = new Set();
    return parts.map((part) => {
      const list = WHO[part.who];
      let name = rng.weighted(list);
      if (names.has(name)) name = rng.weighted(list);
      names.add(name);
      return { low: false, acts: null, lays: null, turn: 0, ...part, name, manner: part.manner ?? CAST[name].manner, x: 0, z: 0, yaw: 0 };
    });
  }
}
