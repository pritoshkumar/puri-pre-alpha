// The two kinds of roof on the gatehouses of Puri, after photographs of 2024 to 2026 (docs/references/landmarks.md).
//
//  * slabRoof: a few great overhanging slabs. Each runs round the roof in one piece, with an upright edge, a top worn hollow, corners that
//    turn up, and a deep dark gap below it.
//  * ribbedRoof: many low limewashed tiers, crossed by upright ribs that stand above one another from the eave to the crown.
//
// Outlines are rings of [x, z] with positive winding; every tier is the outline of the eave made smaller, so all edges stay parallel.

import { cross, normalize, sub } from '../shared/mesh_builder.js';
import { dist, joint, lerp, mix, offsetLine, range, scaleRing, skin, tapered } from './geom.js';
import { dimmed, onEdges, pidhaRoof } from './ornament.js';
import { grain, soiled } from './wear.js';

const BAND = 1.2; // height of the recess between two stacks of tiers, in tiers

/** @param {readonly number[]} stacks tiers in every stack @returns the height of one tier and a tier's scale at a height above the eave */
function measures(stacks, height, top) {
  const tiers = stacks.reduce((a, b) => a + b, 0);
  return { u: height / (tiers + BAND * (stacks.length - 1)), at: (h) => 1 - (1 - top) * (h / height) };
}

/** By level of detail: [metres from a corner, share of the lift that a slab has there]. */
const BEND = [[[0, 1], [0.3, 0.4], [1, 0]], [[0, 1], [0.9, 0]]];
/** Profile of one slab in shares of its height: the gap under it, its upright edge; the rest is the slope to the next one. */
const SLAB = Object.freeze({ gap: 0.25, edge: 0.41 });

/** How much every corner of an outline turns up: 1 where two long edges meet, less at the corners of a projection, 0 in a nook. */
function upturned(ring) {
  const n = ring.length;
  return ring.map((o, i) => {
    const [a, b] = [ring[(i + n - 1) % n], ring[(i + 1) % n]];
    const [l1, l2] = [dist(a, o), dist(o, b)];
    const turn = ((o[0] - a[0]) * (b[1] - o[1]) - (o[1] - a[1]) * (b[0] - o[0])) / (l1 * l2);
    return turn < 0.5 ? 0 : Math.min(l1, l2) > 0.8 ? 1 : 0.55;
  });
}

/** Where along an edge the mesh of a slab has a column: [share of the edge, share of the lift], from corner to corner. */
function stations(len, [a, b], columns, lod) {
  const reach = Math.min(1, (0.42 * len) / BEND[lod].at(-1)[0]);
  const from = a ? BEND[lod].map(([d, s]) => [(d * reach) / len, a * s]) : [[0, 0]];
  const to = b ? BEND[lod].map(([d, s]) => [1 - (d * reach) / len, b * s]).reverse() : [[1, 0]];
  if (len < 0.8) return [[0, a], [1, b]];
  const [s0, s1] = [from.at(-1)[0], to[0][0]];
  return [...from, ...range(columns - 1, (k) => [lerp(s0, s1, (k + 1) / columns), 0]), ...to];
}

/**
 * Closed skin through rows of points, bottom to top, all with the same number of columns. Every piece is flat.
 * @param {Array<{points: Array<[number, number, number]>, ao: number, soil: number}>} rows
 * @param {number[]} along metres along the outline at every column
 * @param {Array<[number, number, number]>} bands for the strip above every row: texture height at its foot and its top, metres of texture per
 *   metre along the edge
 */
function sheet(mb, material, rows, along, bands, { color, wear, course }) {
  const g = { positions: [], normals: [], uvs: [], tints: [], indices: [] };
  const rgb = [];
  for (let r = 0; r + 1 < rows.length; r++) {
    const [lo, hi] = [rows[r], rows[r + 1]];
    const [v0, v1, per] = bands[r];
    for (let c = 0; c + 1 < along.length; c++) {
      // Seen from outside the next column is on the left.
      const corners = [[lo, c + 1, v0], [lo, c, v0], [hi, c, v1], [hi, c + 1, v1]];
      const [q0, p0, p1, q1] = corners.map(([row, k]) => row.points[k]);
      const across = cross(sub(p1, q0), sub(q1, p0));
      if (Math.hypot(...across) < 1e-6) continue;
      const base = g.positions.length / 3;
      const normal = normalize(across);
      for (const [row, k, v] of corners) {
        g.positions.push(...row.points[k]);
        g.normals.push(...normal);
        g.uvs.push(-per * along[k] + course * 0.83, v);
        rgb.length = 0;
        if (wear) soiled(wear, k, course, row.soil, rgb);
        else rgb.push(255, 255, 255);
        g.tints.push(...rgb, Math.round(255 * row.ao));
      }
      g.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }
  if (g.indices.length) mb.emit(material, g, { color });
}

/** Pointed stone on a corner of a slab, leaning out a little. lift: height of the slab's edge there and `side` metres along from there. */
function horn(mb, material, ring, i, y, [lift, beside], { side, rise, color }) {
  const n = ring.length;
  const [before, o, after] = [ring[(i + n - 1) % n], ring[i], ring[(i + 1) % n]];
  const [l1, l2] = [dist(before, o), dist(o, after)];
  const [d1, d2] = [[(o[0] - before[0]) / l1, (o[1] - before[1]) / l1], [(after[0] - o[0]) / l2, (after[1] - o[1]) / l2]];
  const O = [o[0], y + lift, o[1]];
  const A = [o[0] - d1[0] * side, y + beside, o[1] - d1[1] * side];
  const B = [o[0] + d2[0] * side, y + beside, o[1] + d2[1] * side];
  const inner = [A[0] + d2[0] * side, y + beside, A[2] + d2[1] * side];
  const tip = [o[0] + (d1[0] - d2[0]) * side * 0.25, y + lift + rise, o[1] + (d1[1] - d2[1]) * side * 0.25];
  for (const [p, q, ao] of [[O, A, 1], [B, O, 1], [A, inner, 0.8], [inner, B, 0.8]]) mb.tri(material, p, q, tip, { color, ao });
}

/**
 * Roof of great slabs. From more than 600 m away it is the plain stepped roof of ornament.js, whose outline is the same.
 * @param {{ring: Array<[number, number]>, y: number, height: number, stacks: readonly number[], top: number, cx?: number, cz?: number,
 *   lod: number, material: string, color: number, bandColor?: number, soffit: number, wear?: import('./wear.js').Wear | null, neck?: number,
 *   lift?: number, points?: number, slab?: {gap: number, edge: number}, column?: number, joints?: boolean, hidden?: [number, number] | null,
 *   onLedge?: (ring: Array<[number, number]>, y: number, wall: Array<[number, number]>, height: number) => void}} o
 *   top: scale of the outline at the top; soffit: scale down to which the eave is closed underneath, i.e. where the wall is; neck: how far the
 *   wall between two slabs stands back; lift: of the corners, metres; points: size of the pointed stones on them; slab: its profile; column: width of the pieces that weather differently; joints: the
 *   material shows squared stone; hidden: direction in which nobody ever sees more than a glimpse of the roof
 * @returns {{y: number, ring: Array<[number, number]>}} where the crown stands
 */
export function slabRoof(mb, o) {
  const { ring, y, height, stacks, top, cx = 0, cz = 0, lod, material, color, bandColor, soffit, wear = null, neck = 0.24, lift = 0.11, points = 1, slab: { gap, edge: face } = SLAB, column = 1.5, joints = true, hidden = null, onLedge, porchCusps = false } = o;
  if (lod === 2) return pidhaRoof(mb, { ring, y, height, stacks, top, cx, cz, lod, material, color, bandColor, soffit, wear });
  const { u, at } = measures(stacks, height, top);
  const n = ring.length;
  const outline = (h) => scaleRing(ring, at(h), at(h), cx, cz);
  const corners = lift ? upturned(ring) : ring.map(() => 0);
  const faces = ring.map((p, i) => {
    const q = ring[(i + 1) % n];
    const away = hidden && ((q[1] - p[1]) * hidden[0] - (q[0] - p[0]) * hidden[1]) / dist(p, q) > 0.9;
    return away || lod ? 1 : Math.max(1, Math.round((dist(p, q) - 2) / column));
  });
  const course = (k) => (joints ? [joint(k) + 0.035, joint(k + 1) - 0.035] : [0, 0.3]);
  let h = 0;
  let slab = 0;
  stacks.forEach((count, j) => {
    for (let i = 0; i < count; i++, slab++) {
      const [edge, next] = [outline(h), outline(h + u)];
      const [y0, y1] = [y + h + gap * u, y + h + (gap + face) * u];
      const last = i === count - 1;
      const back = offsetLine(edge, -neck);
      const end = offsetLine(next, last ? -0.02 : -neck);
      const cells = edge.map((p, e) => stations(dist(p, edge[(e + 1) % n]), [corners[e], corners[(e + 1) % n]], faces[e], lod));
      const place = (line, rise) => {
        const points = cells.flatMap((cell, e) => cell.slice(0, -1).map(([t, up]) => {
          const [x, z] = mix(line[e], line[(e + 1) % n], t);
          return [x, rise(up * lift), z];
        }));
        return [...points, points[0]];
      };
      const along = [0];
      cells.forEach((cell, e) => {
        const [from, len] = [along.at(-1), dist(edge[e], edge[(e + 1) % n])];
        for (const [t] of cell.slice(1)) along.push(from + t * len);
      });
      const hollow = edge.map((p, e) => mix(p, end[e], 0.5));
      const rows = [
        { points: place(slab ? back : scaleRing(ring, soffit, soffit, cx, cz), () => (slab ? y + h : y)), ao: 0.22, soil: 0.5 },
        ...(slab ? [{ points: place(back, () => y0 + 0.02), ao: 0.16, soil: 0.5 }] : []),
        { points: place(edge, (up) => (slab ? y0 : y + 0.04) + up * 0.8), ao: slab ? 0.42 : 0.5, soil: 0.7 },
        { points: place(offsetLine(edge, 0.025), (up) => y1 + up), ao: 1, soil: 0.35 },
        ...(lod ? [] : [{ points: place(hollow, (up) => lerp(y1, y + h + u, 0.36) + up * 0.45), ao: 0.95, soil: 0.1 }]),
        { points: place(end, () => y + h + u), ao: 0.5, soil: 0.45 },
      ];
      const k = (slab * 3) % 8;
      const [upright, slope] = [course(k), course(k + 1)];
      const bands = rows.slice(1).map((_, r, all) => (r === all.length - (lod ? 2 : 3) ? [...upright, 0.7] : [...slope, 0.7]));
      sheet(mb, material, rows, along, bands, { color, wear, course: slab });
      if (lod === 0) corners.forEach((up, c) => up && horn(mb, material, offsetLine(edge, 0.025), c, y1 - 0.02, [up * lift, up * lift * 0.5], { side: 0.13 + 0.07 * up, rise: points * (0.06 + 0.1 * up), color }));
      if (porchCusps) frontPorchCrests(mb, material, edge, y0, y1, u, lod, color);
      h += u;
    }
    if (j === stacks.length - 1) return;
    // A recess all round, dark, below the next stack.
    const foot = offsetLine(outline(h), -0.02);
    mb.cap(material, [foot], y + h, { color, ao: 0.6 });
    const wall = offsetLine(outline(h + BAND * u), -neck);
    skin(mb, material, tapered(wall, [[1, h, 0.4, 0.4], [1, h + BAND * u, 0.25]], { y }), { color: bandColor ?? color, wear });
    onLedge?.(foot, y + h, wall, BAND * u);
    h += BAND * u;
  });
  const end = offsetLine(outline(height), -0.02);
  mb.cap(material, [end], y + height, { color, ao: 0.8 });
  return { y: y + height, ring: end };
}

/** East exterior porch roof, photo-informed original architectural molding.
 * 1892 ASI and 7 Oct 2026 photographs show low upright crest stones across
 * terraces, not just corners. Retain five tiers, crown, underside, rear and
 * neighboring roofs. Spacing and thickness are estimates, not survey data. */
function frontPorchCrests(mb, material, edge, y0, y1, unit, lod, color) {
  const centerZ = edge.reduce((a,p)=>a+p[1],0)/edge.length, span=y1-y0;
  onEdges(mb, edge, y0, true, (half,i) => {
    const [p,q]=[edge[i],edge[(i+1)%edge.length]],length=dist(p,q);
    const outwardZ=-(q[0]-p[0])/length,front=outwardZ>.9,ret=Math.abs(outwardZ)<.1;
    if(!front&&!ret)return;
    const margin=Math.min(.36,half*.27),lo=-half+margin,hi=half-margin;
    const visible=x=>front||(ret&&(p[1]+q[1])/2-(q[1]-p[1])*x/length>centerZ+.1);
    const count=Math.max(2,Math.round((hi-lo)/.75)),pitch=(hi-lo)/count;
    const at=t=>.012+.015*t;
    const crest=(x,width)=>{
      const a=width/2,base=.10*unit,shoulder=span+.15*unit,top=span+.30*unit;
      const outline=[[-a,base],[a,base],[a,span*.88],[a*.73,shoulder],[a*.23,top],[-a*.23,top],[-a*.73,shoulder],[-a,span*.88]];
      const face=outline.map(([u,y])=>[x+u,y,at(Math.min(1,y/span))]),back=outline.map(([u,y])=>[x+u,y,-.085-.08*Math.max(0,(y-span)/unit)]);
      if(lod){mb.face(material,face,{color,ao:.9});return;}
      const core=outline.map(([u,y])=>[x+u*.78,base+(y-base)*.96,at(Math.min(1,y/span))+.018]);
      mb.face(material,core,{color,ao:.94});
      for(let j=0;j<face.length;j++){const k=(j+1)%face.length;mb.quad(material,face[j],face[k],core[k],core[j],{color,ao:.85});mb.quad(material,back[j],back[k],face[k],face[j],{color,ao:.77});}
    };
    const segments=front?[[lo,hi]]:(visible(lo)?[[lo,-.10]]:[[.10,hi]]);
    for(const [a,b] of segments)if(b-a>.22){
      const profile=[[span*.53,.020],[span*.66,.048],[span*.80,.048],[span*.94,.028]];
      for(let j=0;j+1<profile.length;j++){const [y,z]=profile[j],[Y,Z]=profile[j+1];mb.quad(material,[a,y,z],[b,y,z],[b,Y,Z],[a,Y,Z],{color,ao:j===0?.76:.95});}
    }
    for(let k=0;k<count;k++){const x=lo+(k+.5)*pitch;if(visible(x))crest(x,Math.min(.32,pitch*.47));}
  });
}

/**
 * Upright stones on the edge of a tier. Their places are given as shares of every edge, so that those of all tiers stand above one another
 * and read as ribs that run up the roof: each begins in front of the gap under its tier and ends in front of the next one. What only birds
 * could see of them is left out. Those next to a corner are seen from behind as well, past the corner.
 */
function uprights(mb, material, line, places, { y0, y1, tip, width, proud, color, seed, flat }) {
  onEdges(mb, line, y0, true, (half, i) => {
    for (const share of places(i)) {
      const x = share * half;
      const ao = 0.86 + 0.14 * grain(seed, i, Math.round(share * 50));
      const [a, low, tall] = [width / 2, y1 - y0, tip - y0];
      const z = (v) => 0.06 + ((proud - 0.06) * v) / tall;
      const look = { color, uvOrigin: [x * 2.3, 0.06] };
      const corner = half - Math.abs(x) < 0.45;
      if (flat) {
        const front = [[x - a, 0, z(low)], [x + a, 0, z(low)], [x + a * 0.7, tall, z(low)], [x - a * 0.7, tall, z(low)]];
        mb.face(material, front, { ...look, aos: [0.7, 0.7, ao, ao] });
        if (corner) mb.face(material, front.reverse(), { ...look, ao: 0.8 });
        continue;
      }
      const head = low + 0.45 * (tall - low);
      const plate = [[x - a, 0, z(0)], [x + a, 0, z(0)], [x + a, head, z(head)], [x, tall, z(tall)], [x - a, head, z(head)]];
      mb.face(material, plate, { ...look, aos: [0.7, 0.7, ao, ao, ao] });
      if (corner) {
        mb.face(material, plate.slice().reverse(), { ...look, ao: 0.8 });
        mb.quad(material, [x - a, 0, -0.12], [x + a, 0, -0.12], [x + a, 0, z(0)], [x - a, 0, z(0)], { ...look, ao: 0.4 });
      }
      for (const s of [1, -1]) {
        const side = [[x + s * a, 0, z(0)], [x + s * a, 0, -0.12], [x + s * a, head, -0.12], [x + s * a, head, z(head)]];
        mb.face(material, s > 0 ? side : side.reverse(), { color, ao: 0.5 });
      }
    }
  });
}

/** Rows of small sunken fields between the uprights of a tier. */
function fields(mb, material, line, places, { y0, y1, width, color }) {
  const [a, b] = [lerp(y0, y1, 0.26), lerp(y0, y1, 0.82)];
  onEdges(mb, line, 0, true, (half, i) => {
    const at = places(i);
    for (let k = 0; k + 1 < at.length; k++) {
      const [x0, x1] = [at[k] * half + width * 0.75, at[k + 1] * half - width * 0.75];
      const count = Math.min(4, Math.floor((x1 - x0) / 0.34));
      for (let m = 0; m < count; m++) {
        const x = lerp(x0, x1, (m + 0.5) / count);
        mb.quad(material, [x - 0.085, a, 0.005], [x + 0.085, a, 0.005], [x + 0.085, b, 0.005], [x - 0.085, b, 0.005], { color, aos: [0.5, 0.5, 0.3, 0.3], uvOrigin: [x, 0.05] });
      }
    }
  });
}

/**
 * Roof of many low tiers with ribs that run from the eave to the crown.
 * @param {{ring: Array<[number, number]>, y: number, height: number, stacks: readonly number[], top: number, lod: number, material?: string,
 *   color: number, soffit: number, wear: import('./wear.js').Wear | null, places: (edge: number) => readonly number[], width?: number}} o
 *   places: where along every edge of the ring the ribs stand, as shares from -1 (left, for someone in front of it) to 1; width: of a rib
 * @returns {{y: number, ring: Array<[number, number]>}} where the crown stands
 */
export function ribbedRoof(mb, { ring, y, height, stacks, top, lod, material = 'temple_limewash', color, soffit, wear, places, width = 0.42 }) {
  if (lod === 2) return pidhaRoof(mb, { ring, y, height, stacks, top, lod, material, color, soffit, wear: null });
  const { u, at } = measures(stacks, height, top);
  const reach = Math.max(...ring.map(([x, z]) => Math.hypot(x, z)));
  const tuck = 0.13 / reach;
  const [drip, face, slope] = [0.5, 0.12, 0.42]; // dirt gathers on the tops and hangs from the edges
  let h = 0;
  let tier = 0;
  stacks.forEach((count, j) => {
    const levels = j === 0 ? [[soffit, 0, 0.3]] : [];
    for (let i = 0; i < count; i++, tier++) {
      const [s, next] = [at(h), at(h + u)];
      if (tier) levels.push([s - tuck * (i ? 1 : 2), h, 0.25], ...(lod ? [] : [[s - tuck * (i ? 1 : 2), h + 0.09 * u, 0.2, 0.4]]));
      const [y0, y1] = [tier ? h + 0.11 * u : h, h + 0.7 * u];
      levels.push([s, y0, 0.45, drip, tier % 8], [s, y1, 1, face], [s, y1, 1, slope], [next - tuck * (i === count - 1 ? 0 : 1), h + u, i === count - 1 ? 0.8 : 0.35, slope]);
      const edge = scaleRing(ring, s, s);
      const stone = { y0: y + y0, y1: y + y1, width: width * (0.55 + 0.45 * s) };
      uprights(mb, material, edge, places, { ...stone, y0: y + h, tip: y + h + (i === count - 1 ? 0.95 : 1.04) * u, proud: 0.17, color, seed: tier * 31, flat: lod > 0 });
      if (lod === 0) fields(mb, material, edge, places, { ...stone, color: dimmed(color, 0.82) });
      h += u;
    }
    skin(mb, material, tapered(ring, levels, { y }), { color, wear });
    if (j === stacks.length - 1) return;
    // The recess between two stacks: a ledge, a shaded wall, and one broad pilaster in the middle of every side.
    const [ledge, wall] = [at(h), at(h + BAND * u) - tuck * 2];
    const [edge, back] = [scaleRing(ring, ledge, ledge), scaleRing(ring, wall, wall)];
    mb.cap(material, [edge], y + h, { color, ao: 0.6 });
    skin(mb, material, tapered(ring, [[wall, h, 0.5, 0.5], [wall, h + BAND * u, 0.3, 0.2]], { y }), { color, wear });
    if (lod === 0) {
      onEdges(mb, back, y + h, true, (half, i) => {
        if (places(i).includes(0)) mb.box(material, -0.3, 0, 0, 0.3, BAND * u + 0.02, 0.2, { faces: 'xXz', color, ao: 0.85 });
      });
    }
    h += BAND * u;
  });
  const crown = scaleRing(ring, top, top);
  mb.cap(material, [crown], y + height, { color, ao: 0.8 });
  return { y: y + height, ring: crown };
}
