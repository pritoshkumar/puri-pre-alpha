// Solid shapes emitted by content builders and consumed by the collision world.
// Everything visible that a person could not walk through must emit one of these; nothing invisible may.
//
// Heights are absolute world metres. Rings follow polygon.js winding (positive area).

import { signedArea, withWinding } from './polygon.js';

/**
 * @typedef {{type: 'prism', ring: Array<[number, number]>, y0: number, y1: number, tag: string}} PrismCollider
 *   Vertical solid with a flat top. A person can stand on top; whether they can step up is the controller's business.
 * @typedef {{type: 'cylinder', x: number, z: number, r: number, y0: number, y1: number, tag: string}} CylinderCollider
 * @typedef {{type: 'ramp', ring: Array<[number, number]>, y0: number, plane: [number, number, number], tag: string}} RampCollider
 *   Solid whose top is the plane y = a*x + b*z + c. Use one ramp per stair flight.
 * @typedef {PrismCollider | CylinderCollider | RampCollider} Collider
 */

/** @param {string} tag what the player bumped into, e.g. 'building:way/123', 'barrier:wall', 'prop:street_lamp' */
export function prism(ring, y0, y1, tag) {
  return { type: 'prism', ring: withWinding(ring, true), y0, y1, tag };
}

export function cylinder(x, z, r, y0, y1, tag) {
  return { type: 'cylinder', x, z, r, y0, y1, tag };
}

/** Ramp rising from height yA at point a to yB at point b (both [x, z]). */
export function ramp(ring, y0, a, yA, b, yB, tag) {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const k = (yB - yA) / (dx * dx + dz * dz);
  return { type: 'ramp', ring: withWinding(ring, true), y0, plane: [k * dx, k * dz, yA - k * (dx * a[0] + dz * a[1])], tag };
}

/** Oriented box footprint, e.g. for a stall, vehicle or wall piece. yaw as in mesh_builder.rotationY. */
export function boxRing(x, z, halfX, halfZ, yaw = 0) {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  return [[-halfX, -halfZ], [halfX, -halfZ], [halfX, halfZ], [-halfX, halfZ]].map(([lx, lz]) => [
    x + c * lx + s * lz,
    z - s * lx + c * lz,
  ]);
}

/** Problems as strings; empty when valid. */
export function checkCollider(c) {
  const problems = [];
  const finite = (...v) => v.every(Number.isFinite);
  if (typeof c.tag !== 'string' || !c.tag) problems.push('missing tag');
  if (c.type === 'prism' || c.type === 'ramp') {
    if (!(c.ring?.length >= 3) || !c.ring.every((p) => finite(...p))) problems.push('bad ring');
    else if (signedArea(c.ring) <= 0) problems.push('ring has non-positive area');
    if (c.type === 'prism' && !(finite(c.y0, c.y1) && c.y1 > c.y0)) problems.push('bad height range');
    if (c.type === 'ramp' && !finite(c.y0, ...c.plane)) problems.push('bad plane');
  } else if (c.type === 'cylinder') {
    if (!finite(c.x, c.z, c.r, c.y0, c.y1) || c.r <= 0 || c.y1 <= c.y0) problems.push('bad cylinder');
  } else problems.push(`unknown type ${c.type}`);
  return problems;
}
