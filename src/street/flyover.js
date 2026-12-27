// The foot of a flyover. Flyovers are mapped but not modelled, so the first metres of the ramp rise between two parapets, are
// closed by barricades at the bottom and end in front of a hoarding. MODELLED, including the slope and the length.

import { boxRing, prism, ramp } from '../shared/colliders.js';
import { placement } from '../shared/mesh_builder.js';
import { closestOnLine } from '../shared/polygon.js';
import { FENCE, SET_BACK, raiseBoard } from './limits.js';
import { SCHEMES, barricade } from './steel.js';

export const FLYOVER_TEXT = 'The flyover is not modelled';
const LENGTH = 14;
const RISE = 0.8;
const PARAPET = Object.freeze({ width: 0.22, height: 0.85 });
const HOARDING = 2.1;
const BESIDE = 0.35; // m to the carriageway of the streets on either side
const SHEET = 0x7f9db0;
const UNIT = 2.1;

/** Free width to the left and right of the ramp: as wide as its street, if the streets beside it leave that much. */
function room(c, roads) {
  const [dx, dz] = [Math.sin(c.yaw), Math.cos(c.yaw)];
  const reach = LENGTH + 40;
  const near = roads.segments.filter((s) => s.id !== c.seg && s.line.some((p) => Math.abs(p[0] - c.x) < reach + 60 && Math.abs(p[1] - c.z) < reach + 60));
  const free = { l: c.width / 2 + PARAPET.width, r: c.width / 2 + PARAPET.width };
  for (let u = SET_BACK; u <= SET_BACK + LENGTH; u += 0.5) {
    const [x, z] = [c.x + dx * u, c.z + dz * u];
    for (const s of near) {
      const hit = closestOnLine(x, z, s.line);
      const side = (hit.x - x) * dz - (hit.z - z) * dx > 0 ? 'l' : 'r';
      free[side] = Math.min(free[side], hit.dist - s.width / 2 - s.sidewalk[side === 'l' ? 'l' : 'r'] - BESIDE);
    }
  }
  return free;
}

export function buildFlyoverFoot(out, c, roads) {
  const { mb, lod, ground } = out;
  const { l, r } = room(c, roads);
  if (l + r < 2) throw new Error(`no room for the foot of the flyover at (${c.x}, ${c.z})`);
  const [sin, cos] = [Math.sin(c.yaw), Math.cos(c.yaw)];
  const at = (x, z) => [c.x + cos * x + sin * z, c.z - sin * x + cos * z]; // x to the left, z up the ramp
  const [z0, z1] = [SET_BACK, SET_BACK + LENGTH];
  const y0 = ground(...at(0, z0));
  const y1 = Math.max(y0, ground(...at(0, z1))) + RISE;
  const low = Math.min(y0, ...[-r, l].flatMap((x) => [z0, (z0 + z1) / 2, z1].map((z) => ground(...at(x, z))))) - 0.2;
  const ring = [at(-r, z0), at(l, z0), at(l, z1), at(-r, z1)];
  out.colliders.push(ramp(ring, low, at(0, z0), y0 + PARAPET.height, at(0, z1), y1 + PARAPET.height, 'limit:ramp'));
  const mid = at((l - r) / 2, z1);
  out.colliders.push(prism(boxRing(...mid, (l + r) / 2, 0.05, c.yaw), low, y1 + HOARDING, 'limit:ramp'));
  const [bx, bz] = at((l - r) / 2, z0);
  out.colliders.push(prism(boxRing(bx, bz, (l + r) / 2, 0.05, c.yaw), low, y0 + FENCE.height, 'limit:barricade'));

  if (mb) {
    const w = PARAPET.width;
    const h = PARAPET.height;
    mb.within(placement(c.x, 0, c.z, c.yaw), () => {
      mb.quad('asphalt', [-r + w, y0 + 0.01, z0], [-r + w, y1, z1], [l - w, y1, z1], [l - w, y0 + 0.01, z0]);
      for (const [a, b] of [[-r, -r + w], [l - w, l]]) {
        mb.quad('concrete', [b, low, z0], [b, low, z1], [b, y1 + h, z1], [b, y0 + h, z0]); // towards +x is seen from the left
        mb.quad('concrete', [a, low, z1], [a, low, z0], [a, y0 + h, z0], [a, y1 + h, z1]);
        mb.quad('concrete', [a, y0 + h, z0], [b, y0 + h, z0], [b, y1 + h, z1], [a, y1 + h, z1]);
        mb.quad('concrete', [b, low, z0], [a, low, z0], [a, y0 + h, z0], [b, y0 + h, z0]);
      }
      mb.quad('concrete', [-r, low, z1], [l, low, z1], [l, y1, z1], [-r, y1, z1]);
      const s = z1 - 0.02;
      mb.quad('metal_sheet', [l, y1 - 0.02, s], [-r, y1 - 0.02, s], [-r, y1 + HOARDING, s], [l, y1 + HOARDING, s], { color: SHEET });
      mb.quad('metal_sheet', [-r, y1, z1 + 0.02], [l, y1, z1 + 0.02], [l, y1 + HOARDING, z1 + 0.02], [-r, y1 + HOARDING, z1 + 0.02], { color: SHEET, ao: 0.8 });
      const n = Math.max(1, Math.ceil((l + r) / UNIT - 0.02));
      for (let i = 0; i < n; i++) {
        mb.within(placement(-r + ((l + r) * (i + 0.5)) / n, y0, z0, Math.PI), () => barricade(mb, (l + r) / n, lod, SCHEMES.limit));
      }
    });
  }
  const [x, z] = at((l - r) / 2, z0 + 0.16);
  raiseBoard(out, x, z, c.yaw + Math.PI, FLYOVER_TEXT, out.faces['limit:flyover'], l + r - 0.6);
}
