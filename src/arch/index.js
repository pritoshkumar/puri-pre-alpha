import { holdCoastalVolume, isCoastalUnknownLowRoof, UNKNOWN_COASTAL_ROOF_HEIGHT } from './coastal_hold.js';
import { MeshBuilder } from '../shared/mesh_builder.js';
import { prism } from '../shared/colliders.js';
// Ordinary buildings of the town, generated from their mapped outlines. See docs/references/architecture.md for what is
// known about the real ones and what is assumed here.

import { Pen } from './pen.js';
import { planOf } from './plan.js';
import { describe, profileOf } from './profile.js';
import { NOWHERE, createTown } from './town.js';
import { collidersOf, massOf } from './massing.js';
import { layoutOf } from './layout.js';
import { pitchedRoof } from './roof.js';
import { drawNear } from './near.js';
import { drawFar, drawMiddle } from './far.js';
import { drawShrine } from './shrine.js';

export { createTown, profileOf };

/** Most triangles of one house at each level. Few houses need as many: the averages are far lower. */
export const LIMIT = Object.freeze([5000, 600, 60]);
/** Steps by which LOD 0 and 1 leave out detail until a building is within the budget. */
const LEVELS = [9, 6];
/** Buffers are reused from building to building. */
const pen = new Pen();

/** Mapped name of a building, with the remark that what one sees there is not its real front. */
function nameplate(building, plan, p, mass) {
  const w = p.main;
  const [x, z] = w ? [w.f.ox + (w.f.ux * w.L) / 2 + w.f.nx * 0.3, w.f.oz + (w.f.uz * w.L) / 2 + w.f.nz * 0.3] : [p.x, p.z];
  const { en, or } = building.name;
  return {
    kind: 'building', text: { en: en ?? or, ...(or ? { or } : {}) }, x, y: Math.min(mass.y[0] + 2.7, mass.crown), z, src: building.src,
    note: { en: `Name and outline are mapped. The building shown is a generic model, not its real appearance${p.row ? `, and so is that it is divided into ${p.row.length} parts` : ''}.` },
  };
}

/** What can be written on a house: trades, and places by their key in src/signage/catalogue.js (`string`). */
function lettersOf({ signs, faces }) {
  if (!signs && !faces) return undefined;
  return (q) => {
    if (!q.string) return signs?.(q) ?? null;
    const face = faces?.[`place:${q.string}`];
    return face ? { uv: face.uv, width: face.width, height: face.height, board: face.style.board } : null;
  };
}

/**
 * @param {any} building docs/ARCHITECTURE.md section 5
 * @param {object} ctx
 * @param {0 | 1 | 2} ctx.lod
 * @param {{heightAt(x: number, z: number): number | null}} ctx.terrain
 * @param {import('./town.js').Town} [ctx.town] from createTown(); street classes, temple, sea
 * @param {(request: {trade?: string, address?: 'danda' | 'chakratirtha' | 'puri', band?: number, width: number, height: number}) => ({uv: [number, number, number, number], width: number, height: number, board?: number} | null)} [ctx.signs]
 *   lettering for a shop sign of that trade, or for the address at its foot, and for that much room (metres): a face of the
 *   sign atlas as src/signage makes them, or null
 * @param {Record<string, any>} [ctx.faces]  all faces of the atlas; the walls take the names of places from it, 'place:puri' and so on
 * @returns {{parts: import('../shared/mesh_builder.js').MeshPart[], colliders: any[], instances: any[], labels: any[]}}
 */
// This exact unknown roofprint keeps its footprint/support. No house facade, shutters, steps,
// porch, signs, entrances or upper-storey ornament are inferred. Existing opaque stock materials.
function coastalUnknownLowRoof(building, ctx) {
  const [ring] = building.rings;
  const ground = ring.map(([x, z]) => ctx.terrain.heightAt(x, z));
  if (!ground.every(Number.isFinite)) throw new Error('coastal unknown roof: ground unavailable');
  const base = Math.min(...ground) - 0.5;
  const top = Math.max(...ground) + UNKNOWN_COASTAL_ROOF_HEIGHT;
  const mesh = new MeshBuilder();
  mesh.prism('plaster', ring, base, top, { color: 0xadaaa2, topMaterial: 'metal_sheet', caps: 'both', aoBottom: 0.72, aoTop: 0.96 });
  return { parts: mesh.build(), colliders: [prism(ring, base, top, `building:${building.id}`)], instances: [], labels: [] };
}

export function buildBuilding(building, ctx) {
  if (isCoastalUnknownLowRoof(building)) return coastalUnknownLowRoof(building, ctx);
  if (holdCoastalVolume(building)) return { parts: [], colliders: [], instances: [], labels: [] };
  const plan = planOf(building);
  const p = describe(building, plan, ctx.town ?? NOWHERE);
  const mass = massOf(building, plan, p, ctx.terrain);
  const out = { parts: [], colliders: collidersOf(building, plan, p, mass), instances: [], labels: [] };
  if (building.name) out.labels.push(nameplate(building, plan, p, mass));
  const inner = { ...ctx, signs: lettersOf(ctx) };
  pen.clear();
  for (const house of mass.row ?? [{ building, plan, p, mass }]) {
    drawHouse(house, inner, out);
    pen.keep();
  }
  out.parts = pen.parts();
  // Existing modeled rack stock is an external visual-only prop, preserving whole-building mesh budgets.
  if(ctx.pilot && ctx.lod===0 && building.id==='overture/282b22ac-a9d0-49c1-88ca-1421bc0c8bc2' &&
     out.labels.some(l=>l.trade==='stationery' && l.src==='modelled' && Math.hypot(l.x-713.6794179487055,l.z-617.9698641180246)<1e-7))
    out.instances.push({proto:'street_books_stock_trial',x:712.7966106844648,y:.31182840529363604,z:619.1589671945131,yaw:-1.8262107898181472,scale:1,tint:0xffffff,src:'modelled'});
  return out;
}

/**
 * The houses that a building is drawn as: itself, or the row that a long outline is divided into.
 * @returns {Array<{building: any, plan: import('./plan.js').Plan, p: any, mass: import('./massing.js').Mass}>}
 */
export function housesOf(building, { terrain, town = NOWHERE }) {
  // The neutral roofprint is not a generated house description.
  if (isCoastalUnknownLowRoof(building)) return [];
  if (holdCoastalVolume(building)) return [];
  const plan = planOf(building);
  const p = describe(building, plan, town);
  const mass = massOf(building, plan, p, terrain);
  return mass.row ?? [{ building, plan, p, mass }];
}

/** Draw one house with the pen and add what is written on it to `out`. */
function drawHouse({ plan, p, mass }, ctx, out) {
  const roof = p.roof === 'tile' || p.roof === 'thatch' || p.roof === 'sheet' ? pitchedRoof(plan, p, mass) : null;
  const uShift = (p.seed & 1023) / 64;
  // Heights count from the floor: the wet foot of damp plaster belongs there.
  const vShift = -mass.y[0];

  const written = out.labels.length;
  if (mass.shrine) {
    drawShrine(pen.reset(uShift, vShift), plan, p, mass, ctx.lod);
    return;
  }
  if (ctx.lod === 2) {
    for (let plain = 0; plain < 3; plain++) {
      drawFar(pen.reset(uShift, vShift), plan, p, mass, roof, plain, ctx.signs);
      if (pen.triangles <= LIMIT[2]) break;
    }
    return;
  }
  const strips = layoutOf(plan, p, mass);
  // Large buildings start with less detail; whatever still breaks the budget is drawn again with less.
  const load = strips.reduce((sum, s) => sum + (s.seen ? s.openings.length + s.zones.length * 4 + s.balconies.length * 2 : 0), 0);
  for (let detail = load > 150 ? 2 : load > 75 ? 1 : 0; detail < LEVELS[ctx.lod]; detail++) {
    pen.reset(uShift, vShift);
    out.labels.length = written;
    if (ctx.lod === 1) drawMiddle(pen, plan, p, mass, strips, roof, detail, ctx.signs);
    else drawNear(pen, plan, p, mass, strips, roof, out, detail, ctx);
    if (pen.triangles <= LIMIT[ctx.lod]) break;
  }
}
