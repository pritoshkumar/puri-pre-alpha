// The island pavilion in the Narendra tank, seen from the bank. Island and causeway are read off the mapped outline of the
// tank; the causeway is closed by a gate, so nobody gets to the pavilion.

import { withWinding } from '../shared/polygon.js';
import { guardian, guardianSize } from './beasts.js';
import { feet } from './facts.js';
import { dist, Frame, isRing, moulded, range, rect, skin } from './geom.js';
import { kalingaTemple } from './kalinga.js';
import { BOARD, board, kalasha, PAINT, pidhaRoof } from './ornament.js';

const SALMON = Object.freeze({ material: 'temple_limewash', color: PAINT.salmon });
const COVER = Object.freeze({ material: 'temple_limewash', color: 0xf0dcc8 });
const DECK = 1.5; // m above the bank; modelled: the published 10 ft platform rises from the bed of the tank
const GATE = Object.freeze({ pier: 0.8, height: 3.0, leaf: 2.3 });

/**
 * Island and causeway: the island is the part of the outline with four short sides at right angles, the causeway what joins it
 * to the bank. @returns {{island: Array<[number, number]>, causeway: Array<[number, number]>, frame: Frame, gate: Frame & {half: number}} | null}
 */
export function islandOf(tank) {
  if (!isRing(tank)) return null;
  const n = tank.length;
  const at = (i) => tank[((i % n) + n) % n];
  const start = range(n).find((i) => {
    const sides = range(4, (k) => [at(i + k), at(i + ((k + 1) % 4))]);
    const square = sides.every(([p, q], k) => {
      const [a, b] = sides[(k + 3) % 4];
      const cos = ((b[0] - a[0]) * (q[0] - p[0]) + (b[1] - a[1]) * (q[1] - p[1])) / (dist(a, b) * dist(p, q));
      return Math.abs(cos) < 0.15;
    });
    return square && sides.every(([p, q]) => dist(p, q) > 12 && dist(p, q) < 32);
  });
  if (start === undefined) return null;
  const island = withWinding(range(4, (k) => at(start + k)));
  // From both ends of the island back along the outline to the bank, where the long sides of the tank begin.
  const chain = (from, step) => {
    const out = [];
    for (let i = from; out.length < 5; i += step) {
      out.push(at(i + step));
      if (dist(at(i + step), at(i + 2 * step)) > 45) break;
    }
    return out;
  };
  const [before, after] = [chain(start, -1), chain(start + 3, 1)];
  const causeway = withWinding([...before.slice().reverse(), ...after]);
  const [a, b] = [before.at(-1), after.at(-1)];
  const [cx, cz] = island.reduce(([x, z], p) => [x + p[0] / 4, z + p[1] / 4], [0, 0]);
  const bank = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const neck = [(before[0][0] + after[0][0]) / 2, (before[0][1] + after[0][1]) / 2];
  const side = [at(start), at(start + 3)]; // the island's side towards the causeway
  const normal = [side[0][1] - side[1][1], side[1][0] - side[0][0]];
  const sign = Math.sign(normal[0] * (bank[0] - cx) + normal[1] * (bank[1] - cz)) || 1;
  return {
    island,
    causeway,
    frame: new Frame(cx, cz, sign * normal[0], sign * normal[1]),
    gate: Object.assign(new Frame(bank[0], bank[1], bank[0] - neck[0], bank[1] - neck[1]), { half: dist(a, b) / 2 }),
  };
}

export function buildNarendra(work) {
  const { landmark, lod, mb } = work;
  if (landmark.name) work.label(landmark.name, landmark.x, work.ground(landmark.x, landmark.z) + 4, landmark.z, 'place', { src: landmark.src });
  const plan = islandOf(landmark.rings?.[0]);
  if (!plan) return void work.rests('tank', landmark.src, 'no island in the outline: nothing is modelled');
  const { island, causeway, frame, gate } = plan;
  const y = work.ground(gate.x, gate.z);
  const deck = y + DECK;

  // Platform: a panelled plinth with a rounded edge.
  const foot = lod === 0
    ? [[0.35, -1.2, 0.5], [0.35, 0.15, 0.8], [0.15, 0.25, 0.7], [0, 0.32], [0, DECK - 0.4], [0.12, DECK - 0.32, 0.7], [0.18, DECK - 0.16], [0.12, DECK]]
    : [[0.3, -1.2, 0.5], [0, 0.2], [0, DECK - 0.35], [0.14, DECK]];
  const levels = moulded(island, foot, { y });
  skin(mb, SALMON.material, levels, { color: SALMON.color });
  mb.cap('stone_paving', [levels.at(-1).ring], deck, {});
  work.solid('platform', island, y - 1.2, deck);

  // Main pavilion facing the causeway, and a small open one on each corner.
  const local = island.map((p) => frame.in(p));
  const [hx, hz] = [Math.min(...local.map(([x]) => Math.abs(x))), Math.min(...local.map(([, z]) => Math.abs(z)))];
  const row = [
    { form: 'pidha', across: feet(32), along: feet(16), height: feet(20), stacks: [3] },
    { form: 'pidha', across: feet(15), along: feet(15), height: feet(20) * 0.9, stacks: [3] },
  ];
  const blocks = [];
  mb.within(frame.matrix(deck), () => {
    blocks.push(...kalingaTemple(mb, { row, lod, plain: lod === 2, stone: SALMON, wall: SALMON, cover: COVER }));
    for (const sx of [1, -1]) for (const sz of [1, -1]) mb.within([1, 0, 0, sx * (hx - 1.7), 0, 1, 0, 0, 0, 0, 1, sz * (hz - 1.7)], () => corner(mb, lod));
  });
  for (const b of blocks) work.solid('pavilion', rect(b.halfX, b.halfZ, b.x, b.z), deck, deck + b.height * 0.5, frame);
  for (const sx of [1, -1]) for (const sz of [1, -1]) work.solid('corner-pavilion', rect(1.2, 1.2, sx * (hx - 1.7), sz * (hz - 1.7)), deck, deck + 3.4, frame);

  // Causeway with low walls, and the gate at the bank.
  const way = causeway;
  mb.walls('laterite', way, y - 1.2, y + 0.12, { aoBottom: 0.5 });
  mb.cap('stone_paving', [way], y + 0.12, {});
  work.solid('causeway', way, y - 1.2, y + 0.12);
  const longest = way.map((p, i) => ({ p, q: way[(i + 1) % way.length] })).filter(({ p, q }) => dist(p, q) > 12);
  for (const { p, q } of longest) {
    const l = dist(p, q);
    const rail = new Frame((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, q[1] - p[1], p[0] - q[0]).at(0, -0.2);
    mb.within(rail.matrix(y + 0.12), () => mb.box(SALMON.material, -l / 2, 0, -0.16, l / 2, 0.85, 0.16, { faces: 'xXyzZ', color: SALMON.color }));
    work.solid('causeway-wall', rect(l / 2, 0.16), y, y + 0.97, rail);
  }
  const g = Math.max(1.6, gate.half);
  mb.within(gate.matrix(y), () => closedGate(mb, g, lod));
  work.solid('gate', rect(g, 0.12), y, y + GATE.leaf, gate);
  for (const s of [1, -1]) {
    work.solid('gate-pier', rect(GATE.pier / 2, GATE.pier / 2, s * g, 0), y, y + GATE.height, gate);
    work.solid('guardian', rect(0.5, 0.7, s * (g + 0.1), 1.3), y, y + 0.7 + guardianSize('lion') * 0.7, gate);
  }

  const stand = gate.at(-(g + 0.9 + BOARD.width / 2), 1.6);
  mb.within(stand.matrix(y), () => board(mb, lod));
  work.solid('notice-board', rect(BOARD.width / 2, BOARD.depth / 2 + 0.05, 0, -BOARD.depth / 2 - 0.05), y, y + BOARD.foot + BOARD.height, stand);
  work.notice('tank', stand.x, y + BOARD.foot + BOARD.height / 2, stand.z, stand.yaw);

  work.rests('island and causeway, outline', landmark.src);
  work.rests('pavilion 9.8 x 4.9 m with a hall 4.6 m square in front, about 6.1 m high, facing the causeway', 'published');
  work.rests('platform 1.5 m above the bank', 'modelled', 'published as 10 ft high, without saying from where');
  work.rests('colour, tiers of the roof, small pavilions on the corners', 'derived', 'one photograph of 2024');
  work.rests('gate, low walls, notice', 'modelled', 'a gate with two lions at the southern end is published');
}

/** Small open pavilion with a roof in two tiers. */
function corner(mb, lod) {
  const h = 1.15;
  for (const x of [-1, 1]) for (const z of [-1, 1]) mb.box(SALMON.material, x * (h - 0.16) - 0.14, 0, z * (h - 0.16) - 0.14, x * (h - 0.16) + 0.14, 2.1, z * (h - 0.16) + 0.14, { faces: 'xXzZ', color: SALMON.color });
  mb.box(SALMON.material, -h, 2.1, -h, h, 2.4, h, { faces: 'xXYzZ', color: SALMON.color });
  const roof = pidhaRoof(mb, { ring: rect(h + 0.3, h + 0.3), y: 2.4, height: 0.95, stacks: [2], top: 0.3, soffit: 0.78, lod, color: COVER.color });
  kalasha(mb, COVER.material, roof.y, roof.y + 0.6, 0.2, Math.max(lod, 1), COVER.color);
}

/** Two piers, two shut metal leaves, two seated lions outside. Front at +z. */
function closedGate(mb, half, lod) {
  const p = GATE.pier / 2;
  for (const s of [1, -1]) {
    skin(mb, SALMON.material, moulded(rect(p, p, s * half, 0), [[0.06, 0, 0.6], [0.06, 0.4], [0, 0.46, 0.8], [0, GATE.height - 0.5], [0.1, GATE.height - 0.42, 0.7], [0.1, GATE.height - 0.2], [-0.3, GATE.height]]), { color: SALMON.color });
    mb.within([1, 0, 0, s * (half + 0.1), 0, 1, 0, 0, 0, 0, 1, 1.3], () => {
      mb.box('plaster', -0.45, 0, -0.65, 0.45, 0.7, 0.65, { faces: 'xXyzZ', color: PAINT.redBand });
      mb.within([0.7, 0, 0, 0, 0, 0.7, 0, 0.7, 0, 0, 0.7, 0], () => guardian(mb, 'lion', Math.max(lod, 1)));
    });
  }
  const width = half - p;
  for (const s of [1, -1]) {
    const [x0, x1] = s > 0 ? [0.02, width] : [-width, -0.02];
    if (lod === 2) mb.box('metal_painted', x0, 0.14, -0.03, x1, GATE.leaf, 0.03, { faces: 'zZ', color: 0x5c6f62 });
    else {
      for (const y of [0.2, GATE.leaf * 0.5, GATE.leaf - 0.1]) mb.box('metal_painted', x0, y - 0.04, -0.03, x1, y + 0.04, 0.03, { color: 0x5c6f62 });
      const n = Math.round((x1 - x0) / (lod === 0 ? 0.13 : 0.26));
      for (let k = 0; k <= n; k++) {
        const x = x0 + ((x1 - x0) * k) / n;
        mb.box('metal_painted', x - 0.012, 0.16, -0.012, x + 0.012, GATE.leaf, 0.012, { faces: 'xXyzZ', color: 0x5c6f62 });
      }
    }
  }
}
