// What people and the sea leave on the beach: husks of coconuts, leaf plates, paper, wrappers, a line of straw and husks where
// the last high water stopped, and on the damp sand below it the footprints of those who walked along the water. The sand itself
// belongs to the coast module (src/coast), which knows the terrain as well; so these cards lie on the terrain and not on the
// facets of this module. Only level 0, only cards (cards.js). All MODELLED.

import { SEA, TRODDEN } from '../coast/params.js';
import { thing, THINGS } from './cards.js';
import { hash } from './partition.js';
import { insideLoop, regionBox } from './regions.js';

const CELL = 6; // m
const MANY = 0.15; // things per m2 where most people are...
const FEW = 0.006; // ...and on the lonely beach
const WASHED = 0.75; // m above still water: nothing stays below
const WRACK = 1.05; // m: up to here the sea has carried what it left
const RAISED = 0.01; // m that a card floats above the terrain...
const FACET = 3; // m: ...and more in hollows, which the triangles of the beach mesh, up to twice as long, cut across
const MOST = 2400; // cards on one beach
/** Bare feet on damp sand. Heights in metres above still water; metres; steps. The prints are 25 cm long. */
const WALK = { low: 0.3, high: 0.78, cell: 8, luck: 0.85, stride: 0.6, apart: 0.055, least: 12, most: 44 };

const PEOPLE = [['bit', 0.34], ['wrapper', 0.14], ['husk', 0.14], ['paper', 0.09], ['plate', 0.08], ['straw', 0.08], ['bag', 0.07], ['petals', 0.03], ['leaves', 0.03]];
const WAVES = [['straw', 0.56], ['husk', 0.2], ['leaves', 0.14], ['wrapper', 0.1]];

/**
 * How much do people leave here, 0..1? Most around Swargadwar, little far from it. Where the sand itself is trodden and where the
 * wind has drawn ripples is another question: near every way to the beach and along the water, see untrodden() in src/coast/ground.js.
 */
function crowd(x, z) {
  const t = (Math.hypot(x - TRODDEN.around[0], z - TRODDEN.around[1]) - TRODDEN.within) / (TRODDEN.ripplesFrom - TRODDEN.within);
  const k = 1 - Math.min(1, Math.max(0, t));
  return k * k * (3 - 2 * k);
}

/**
 * @param {import('./dressing.js').Env} env
 * @param {number[][]} loops a beach, or a piece of the sea: the mapped coastline is that of high water, below it the sand is
 *   damp and dry again for a few metres
 * @param {{heightAt(x: number, z: number): number | null}} terrain
 */
export function strand({ sheets, later }, loops, terrain) {
  const heightAt = (x, z) => terrain.heightAt(x, z) ?? 0;
  const on = { relief: { at: heightAt }, sheet: (material) => sheets.sheet(material) };
  const box = regionBox(loops);
  const inside = (x, z) => loops.reduce((odd, l) => (insideLoop(x, z, l) ? !odd : odd), false);
  const about = (x, z) => sheets.relief.at(x, z); // near enough to tell where the sea is
  walks(on, later, box, inside, about, heightAt);
  const found = [];
  for (let i = Math.floor(box.minX / CELL); i * CELL < box.maxX; i++) {
    for (let j = Math.floor(box.minZ / CELL); j * CELL < box.maxZ; j++) {
      const [cx, cz] = [(i + 0.5) * CELL, (j + 0.5) * CELL];
      if (about(cx, cz) < SEA.level) continue;
      const mean = CELL * CELL * (FEW + (MANY - FEW) * crowd(cx, cz));
      for (let k = 0, all = Math.floor(3 * mean + hash(i, j, 260)); k < all; k++) { // three times as many, because two of three are dropped above the wrack
        const q = (salt) => hash(i * 64 + k, j, salt);
        const [x, z] = [(i + q(261)) * CELL, (j + q(262)) * CELL];
        if (!inside(x, z)) continue;
        const y = about(x, z);
        if (y < SEA.level + WASHED) continue;
        const sea = y < SEA.level + WRACK;
        if (!sea && q(263) > 1 / 3) continue;
        found.push({ x, z, q, what: pickOf(sea ? WAVES : PEOPLE, q(264)) });
      }
    }
  }
  if (found.length === 0) return;
  const few = Math.min(1, MOST / found.length);
  later.push({
    turn: 0,
    cost: found.length * few * 2,
    draw(free) {
      const share = free * few;
      for (const { x, z, q, what } of found) {
        if (q(265) >= share) continue;
        thing(on, above(heightAt, x, z), x, z, what[Math.floor(q(266) * what.length)], q(267) * Math.PI * 2, 0.8 + 0.5 * q(268), 0.82 + 0.18 * q(269));
      }
    },
  });
}

/** How far a card has to float above the terrain, to lie on the triangles of the beach mesh. */
function above(heightAt, x, z) {
  return RAISED + Math.max(0, (heightAt(x - FACET, z) + heightAt(x + FACET, z) + heightAt(x, z - FACET) + heightAt(x, z + FACET)) / 4 - heightAt(x, z));
}

/** Tracks along the water, each at about the height at which it begins. They may leave the piece of beach, but not the damp sand. */
function walks(on, later, box, inside, about, heightAt) {
  const { low, high, cell, luck, stride, apart, least, most } = WALK;
  const tracks = [];
  for (let i = Math.floor(box.minX / cell); i * cell < box.maxX; i++) {
    for (let j = Math.floor(box.minZ / cell); j * cell < box.maxZ; j++) {
      const q = (salt) => hash(i, j, salt);
      let [x, z] = [(i + q(320)) * cell, (j + q(321)) * cell];
      const level = about(x, z);
      if (q(322) >= luck || level < SEA.level + low || level > SEA.level + high || !inside(x, z)) continue;
      const steps = [];
      const way = q(323) < 0.5 ? 1 : -1;
      for (let k = Math.round(least + (most - least) * q(324)); k > 0; k--) {
        const y = heightAt(x, z);
        const [gx, gz] = [heightAt(x + 1, z) - y, heightAt(x, z + 1) - y];
        const g = Math.hypot(gx, gz);
        if (g < 0.01 || y < SEA.level + low - 0.1 || y > SEA.level + high + 0.1) break;
        const back = Math.max(-0.4, Math.min(0.4, (level - y) / g / 3)); // uphill, to where the track began
        const [dx, dz] = [(-gz * way + gx * back) / g, (gx * way + gz * back) / g];
        const l = Math.hypot(dx, dz);
        const side = k % 2 ? 1 : -1;
        const a = Math.atan2(dz, dx) + side * (0.06 + 0.14 * q(330 + k));
        steps.push({ x: x - (dz / l) * side * apart, z: z + (dx / l) * side * apart, a, side });
        const far = stride * (0.93 + 0.14 * q(380 + k));
        x += (dx / l) * far;
        z += (dz / l) * far;
      }
      if (steps.length >= least / 2) tracks.push({ steps, luck: q(325), size: 0.92 + 0.2 * q(326) });
    }
  }
  if (tracks.length === 0) return;
  later.push({
    turn: 0,
    cost: 2 * tracks.reduce((sum, { steps }) => sum + steps.length, 0),
    draw(share) {
      for (const { steps, luck: k, size } of tracks) {
        if (k >= share) continue;
        for (const { x, z, a, side } of steps) thing(on, above(heightAt, x, z), x, z, THINGS.foot[0], a, size, 1, side > 0 ? -1 : 1);
      }
    },
  });
}

function pickOf(shares, k) {
  let rest = k;
  for (const [what, share] of shares) {
    rest -= share;
    if (rest < 0) return THINGS[what];
  }
  return THINGS.straw;
}
