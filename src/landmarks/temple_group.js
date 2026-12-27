// The main group of Shree Jagannath Temple and the lesser towers inside the inner wall, as they are seen from outside.
// Exterior only: nobody gets closer than the inner wall, no door can be opened, nothing behind a wall is modelled.
//
// Row from west to east on one axis: the great tower (rekha order), the porch hall (pidha order, two stacks of tiers), the
// dance hall (flat roof), the offering hall (pidha order, three stacks).

import { withWinding } from '../shared/polygon.js';
import { guardian, roofLion } from './beasts.js';
import { courtPlan } from './court_plan.js';
import { feet, JAGANNATH, PLAN } from './facts.js';
import { Frame, lerp, range, rect } from './geom.js';
import { NAMED_SHRINES } from './inner_shrines.js';
import { kalingaTemple, pidhaDeula, REDWALL, rekhaDeula, STONE, terracedHall, WHITE } from './kalinga.js';
import { amalaka, PAINT, turned } from './ornament.js';
import { precinctLevels } from './precinct.js';
import { limeWear } from './wear.js';

const WHEEL = Object.freeze({ material: 'metal_painted', color: 0x4a5442 }); // dark, greenish alloy
/**
 * Top of the flag pole above the foot of the wheel. published [chakra-shreekhetra]: a pole of 38 ft of which 25 ft stand above. Counted
 * from the foot of the wheel this leaves 4.1 m above its top, as on photographs (3.2 to 4.2 m).
 */
const FLAG_POLE = feet(25);
const CHAPEL = 10.7; // m; published [thesis-vimana]: chapels on three sides of the tower about 35 ft high

/** Lesser towers: place on the 1910 plan (middle of the row, pixels turned into shares below) and published sizes. */
const px = (x, y) => [(x - 202) / 561, (y - 237) / 403];
const LESSER = Object.freeze([
  // published sizes [thesis-vimala], [thesis-lakshmi], [thesis-surya], [thesis-narasimha]; sanctum first
  { name: 'vimala', at: px(271, 576), row: [{ form: 'rekha', across: 4.6, along: 4.6, height: 18.3 }, { form: 'pidha', across: 7.6, along: 7.6, height: 10.7, stacks: [5, 4] }, { form: 'flat', across: 10.7, along: 5.5, height: 6.7 }, { form: 'flat', across: 4.6, along: 4.6, height: 6.1 }] },
  { name: 'lakshmi', at: px(297, 317), row: [{ form: 'rekha', across: 7.6, along: 7.6, height: 13.7 }, { form: 'pidha', across: 7.6, along: 7.6, height: 10.7, stacks: [6, 5] }, { form: 'flat', across: 4.6, along: 4.6, height: 5.5 }, { form: 'flat', across: 10.7, along: 7.6, height: 6.1 }] },
  { name: 'surya', at: px(430, 285), row: [{ form: 'rekha', across: 9.4, along: 9.4, height: 16.8 }, { form: 'pidha', across: 9.4, along: 9.4, height: 12.2, stacks: [4, 3] }, { form: 'flat', across: 10.7, along: 4.6, height: 6.1 }] },
  { name: 'narasimha', at: px(405, 526), row: [{ form: 'rekha', across: 7.6, along: 7.6, height: 16.8 }], turn: Math.PI },
  // modelled sizes; the 1910 plan shows a building at each of these places
  { at: px(265, 363), row: [{ form: 'rekha', across: 5, along: 5, height: 11 }, { form: 'pidha', across: 5, along: 5, height: 7 }] },
  { at: px(543, 281), row: [{ form: 'rekha', across: 4.6, along: 4.6, height: 10 }, { form: 'pidha', across: 4.6, along: 4.6, height: 6.5 }] },
  { at: px(383, 584), row: [{ form: 'rekha', across: 4.2, along: 4.2, height: 8.5 }] },
  { at: px(435, 577), row: [{ form: 'rekha', across: 4.2, along: 4.2, height: 9 }] },
  { at: px(511, 588), row: [{ form: 'rekha', across: 4.6, along: 4.6, height: 9.5 }] },
  { at: px(477, 587), row: [{ form: 'pidha', across: 9.1, along: 9.6, height: 8.6, stacks: [5] }], door: false },
]);

/** Axis of the main group: from the middle of the great tower towards the offering hall. */
export function groupAxis(plan) {
  const back = plan.withinInner(PLAN.vimana);
  const front = plan.withinInner(PLAN.bhoga);
  return new Frame(back[0], back[1], front[0] - back[0], front[1] - back[1]);
}

/** Heights of the great tower above the ground inside the inner wall. */
export const TOWER = Object.freeze({
  half: JAGANNATH.towerSide / 2,
  plinth: JAGANNATH.plinth,
  bada: JAGANNATH.badaTop - JAGANNATH.innerGround,
  gandi: JAGANNATH.gandiTop - JAGANNATH.innerGround,
  neck: JAGANNATH.amalakaBase - JAGANNATH.innerGround,
  amalaka: JAGANNATH.khapuriBase - JAGANNATH.innerGround,
  lid: JAGANNATH.kalashaBase - JAGANNATH.innerGround,
  pot: JAGANNATH.kalashaTop - JAGANNATH.innerGround,
  topShare: JAGANNATH.gandiTopSide / JAGANNATH.towerSide,
  radius: JAGANNATH.amalakaRadius,
  bhumis: JAGANNATH.bhumis,
});

export function buildTempleGroup(work) {
  const { lod, mb } = work;
  const plan = courtPlan((id) => work.find(id));
  const level = precinctLevels(work, plan);
  const ground = level.road + JAGANNATH.innerGround;
  const axis = groupAxis(plan);
  mb.cap('stone_paving', [plan.inner], ground, { ao: 0.8 });

  mb.within(axis.matrix(ground), () => tower(mb, lod, work.pilot));
  work.solid('tower', rect(TOWER.half + 0.6, TOWER.half + 0.6), ground, ground + TOWER.bada, axis);
  work.solid('tower', rect(TOWER.half * 0.84, TOWER.half * 0.84), ground + TOWER.bada, ground + TOWER.gandi, axis);

  // The halls, each touching the next.
  const { jagamohana: porch, nata, bhoga, innerGround } = JAGANNATH;
  const place = (z, fn) => mb.within(axis.at(0, z).matrix(ground), fn);
  const porchAt = (JAGANNATH.towerSide + porch.side) / 2;
  const nataAt = porchAt + (porch.side + nata.side) / 2;
  const bhogaAt = nataAt + (nata.side + bhoga.alongAxis) / 2;
  const hall = lod === 2 ? 'tri' : 'pancha';
  const levelsOf = (o) => ({ bada: o.eave - innerGround, roof: o.roof - innerGround, top: o.top - innerGround });
  place(porchAt, () => pidhaDeula(mb, { halfX: porch.side / 2, halfZ: porch.side / 2, plinth: porch.plinth, ...levelsOf(porch), stacks: porch.tiers, radius: porch.radius, topShare: porch.topShare, plan: hall, lod, rough: 1, hallFacadeTrial: work.pilot && lod < 2 ? "jagamohana" : null, great: { cushion: porch.cushion, pot: CLAY } }));
  place(nataAt, () => terracedHall(mb, { halfX: nata.side / 2, halfZ: nata.side / 2, plinth: porch.plinth, eave: nata.eave - innerGround, top: nata.top - innerGround, plan: lod === 2 ? 'plain' : 'tri', lod, rough: 2, hallFacadeTrial: work.pilot && lod < 2 ? 'nata' : null }));
  place(bhogaAt, () => pidhaDeula(mb, { halfX: bhoga.across / 2, halfZ: bhoga.alongAxis / 2, plinth: bhoga.plinth, ...levelsOf(bhoga), stacks: bhoga.tiers, radius: bhoga.radius, topShare: bhoga.topShare, plan: hall, lod, rough: 2, hallFacadeTrial: work.pilot && lod < 2 ? "bhoga" : null, great: { cushion: bhoga.cushion, wheel: 0.9 } }));
  work.solid('porch-hall', rect(porch.side / 2 + 0.6, porch.side / 2 + 0.6), ground, ground + porch.eave - innerGround, axis.at(0, porchAt));
  work.solid('dance-hall', rect(nata.side / 2 + 0.6, nata.side / 2 + 0.6), ground, ground + nata.eave - innerGround, axis.at(0, nataAt));
  work.solid('offering-hall', rect(bhoga.across / 2 + 0.6, bhoga.alongAxis / 2 + 0.6), ground, ground + bhoga.eave - innerGround, axis.at(0, bhogaAt));

  for (const { name, at, row: plainRow, turn = 0, door = true } of LESSER) {
    // The spires of the four known temples in their own form, from near one level finer than the rest.
    const named = work.pilot && name ? NAMED_SHRINES[name] : null;
    const look = lod < 2 ? named : { profileWidth: named?.profileWidth };
    const row = named ? plainRow.map((part) => (part.form === 'rekha' ? { ...part, lod: lod === 0 ? 0 : 2, look } : part.form === 'flat' ? { ...part, look: { lift: 0.03 } } : part)) : plainRow;
    const [x, z] = plan.withinInner(at);
    const frame = new Frame(x, z, Math.sin(axis.yaw + turn), Math.cos(axis.yaw + turn));
    // Only what rises above the inner wall can be seen: walls and doors are plain, and full detail is kept for the great tower.
    const low = Math.max(...row.map((r) => r.height)) < 12;
    const blocks = [];
    mb.within(frame.matrix(ground), () => blocks.push(...kalingaTemple(mb, { row, lod: Math.min(2, lod + 1), plain: lod === 2 || (low && lod === 1), rough: 2, door: door && lod === 0, stone: STONE, wall: REDWALL, cover: WHITE })));
    for (const b of blocks) work.solid('lesser-shrine', withWinding(rect(b.halfX, b.halfZ, b.x, b.z)), ground, ground + b.height * (b.form === 'flat' ? 1 : 0.6), frame);
  }

  const [lx, lz] = [axis.x, axis.z];
  if (work.landmark.name) work.label(work.landmark.name, lx, ground + TOWER.neck, lz, 'landmark', { src: work.landmark.src });
  work.rests('great tower: 65.43 m above the road to the top of the wheel, 24.4 m wide', 'published');
  work.rests('great tower: heights of the crown stones, width at the shoulder', 'derived', 'photograph with a solved camera, +/- 0.8 m');
  work.rests('great tower: order of the crown (props, cushion stone with 52 ribs, lid, horned pot), wheel with flames, flags', 'derived', 'photographs of 2013 to 2026; the flag pole ends 25 ft above the foot of the wheel [chakra-shreekhetra]');
  work.rests('great tower: top of the wall, ornament', 'modelled');
  work.rests('halls: widths, number of roof tiers', 'published');
  work.rests('halls: heights of eaves, roofs and tips, bell-shaped crowns', 'derived', 'an aerial and two ground photographs, +/- 1.3 m; the published heights fit the tops of the domes');
  work.rests('place of the group', 'derived', '1910 survey plan fitted to the mapped inner wall; checked against an aerial photograph (x -22 +/- 12, z 31 +/- 5; modelled -29.6, 32.0). The middle line of the outline mapped in OSM lies 7 m further north');
  work.rests('lesser towers', 'published', 'sizes of four; the others are modelled at places shown on the 1910 plan');
  if (work.pilot) {
    work.rests('great tower: five divisions of the wall parted into eleven', 'published', 'number from the DAI survey of the outside; their widths and depths are modelled');
    work.rests('dance hall: seven courses in two tiers, no band between them', 'published', 'Odisha Review 2018; four and three, and the step between them, are modelled');
    work.rests('Vimala, Surya, Narasimha: divisions of the spires; Vimala: seven storeys, four small spires on each side', 'published', 'Odisha Review 2005, by way of our notes; curve of the spires, depths and courses are modelled');
  }
  work.rests('ground inside the inner wall 6.1 m above the road', 'published', 'read in a search excerpt only');
}

/** Reddish pot on the porch hall, as on photographs of 2020 to 2026. */
const CLAY = Object.freeze({ material: 'temple_limewash', color: 0xa8685a });

/**
 * Main tower profile: three pre-existing photo-derived width anchors. Smooth,
 * monotone Hermite interpolation with modeled derivatives, not a new survey.
 * The old generic 7% shoulder tuck accidentally narrowed the measured endpoint.
 * Its succeeding curved neck/crown remains unchanged. All pilot LODs share
 * this same nominal body envelope; off/other temples retain their old curve.
 */
export function mainRekhaProfile(t) {
  const j=JAGANNATH, tm=(38-j.badaTop)/(j.gandiTop-j.badaTop);
  const mid=j.gandiSideAt38/j.towerSide, top=j.gandiTopSide/j.towerSide;
  const [a,b,wa,wb,da,db] = t<=tm ? [0,tm,1,mid,-.20,-.295] : [tm,1,mid,top,-.295,-.39];
  const u=(t-a)/(b-a), h=b-a;
  return (2*u*u*u-3*u*u+1)*wa+(u*u*u-2*u*u+u)*h*da+(-2*u*u*u+3*u*u)*wb+(u*u*u-u*u)*h*db;
}
function tower(mb, lod, pilot = false) {
  rekhaDeula(mb, { ...TOWER, lod, spires: true, bare: true, mainFacadeTrial: pilot, profileWidth: pilot ? mainRekhaProfile : null, mainRoundedTrial: pilot, wallPlan: pilot && lod < 2 ? 'eleven' : undefined });
  greatCrown(mb, lod);
  const { half, bada, gandi } = TOWER;

  // Chapels against the middle of the three free sides, pidha order, about 35 ft high.
  const chapel = { halfX: 3.3, halfZ: 2.6, plinth: 1.2, bada: 5.6, roof: 8.6, top: CHAPEL };
  for (const [s, c] of [[1, 0], [0, -1], [-1, 0]]) {
    mb.within([c, 0, s, s * (half + 1.5), 0, 1, 0, 0, -s, 0, c, c * (half + 1.5)], () => pidhaDeula(mb, { ...chapel, stacks: [3, 3], radius: 0.95, plan: lod === 2 ? 'plain' : 'tri', lod: Math.min(2, lod + 1), wall: STONE }));
  }

  // A lion leans out of each middle projection, two thirds up.
  const t = 0.62;
  const z = half * (pilot ? mainRekhaProfile(t) : (1 - (1 - TOWER.topShare) * t ** 1.2));
  const y = lerp(bada, gandi, t);
  for (const [s, c] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
    mb.within([c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0], () => {
      if (lod === 2) return mb.box(STONE.material, -0.7, y - 0.8, z - 0.4, 0.7, y + 2.2, z + 0.5, { faces: 'xXyYz', color: STONE.color });
      medallion(mb, half, bada, lod);
      mb.box(STONE.material, -0.85, y - 0.8, z - 0.4, 0.85, y, z + 0.55, { faces: 'xXyYz', color: STONE.color });
      return mb.within([1.3, 0, 0, 0, 0, 1.3, 0, y, 0, 0, 1.3, z - 0.45], () => roofLion(mb, STONE));
    });
  }
  wheel(mb, TOWER.pot, lod);
}

/**
 * Crown of the great tower: a recessed neck with seated lions, white props that carry the ribbed cushion stone, a flat lid, and the
 * pot with a red band and four horns. Order and proportions after photographs of 2013 to 2026; the painted mark on the lid is
 * left out.
 */
function greatCrown(mb, lod) {
  const { gandi, neck, amalaka: rim, lid, pot, radius: r } = TOWER;
  const { material, color } = WHITE;
  const wear = limeWear('great-crown');
  const white = { color, wear };
  const round = (rows, look, m = material) => turned(mb, m, rows, { segments: [48, 20, 10][lod], ...look });
  const gap = neck - gandi;

  // From afar the lions and props merge with the neck into one band, half stone and half white.
  if (lod === 2) round([[5.7, gandi + 0.2 * gap, 0.5], [5.9, neck, 0.6]], { color: 0x9a918b }, STONE.material);
  else round([[4.9, gandi + 0.24 * gap, 0.35], [4.5, gandi + 0.4 * gap, 0.4], [4.5, neck - 0.1, 0.25], [5.2, neck + 0.3, 0.2]], { color: STONE.color }, STONE.material);
  amalaka(mb, material, neck, rim, r, lod, { ribs: 52, perRib: 3, neck: 0.74, stain: 0.3, ...white });
  round([[0.74 * r, rim - 0.55, 0.5, 0.8], [0.81 * r, rim + 0.05, 0.9, 0.6, true], [0.8 * r, rim + 0.38, 0.9, 0.7, true], [0.76 * r, rim + 0.4, 0.8, 0.5]], { color: 0xb4b8bb, wear });
  round([[0.76 * r, rim + 0.4, 0.8, 0.6], [0.6 * r, rim + 0.98, 1, 0.15], [0.44 * r, lid - 0.12, 1, 0.1, true], [0.42 * r, lid - 0.02, 1, 0.3, true], [0, lid + 0.02, 0.8]], white);

  // Pot: [radius, share of its height].
  const at = (rows) => rows.map(([a, t, ao, soil, sharp]) => [a, lerp(lid, pot, t), ao, soil, sharp]);
  const red = { color: PAINT.redBand, wear };
  if (lod === 2) {
    round(at([[0.9, 0], [1.5, 0.2], [1.95, 0.42], [1.1, 0.58], [0.75, 0.76], [0.55, 0.95], [0, 1]]), white);
  } else {
    round(at([[0.95, -0.01, 0.6], [0.95, 0.03], [0.8, 0.05], [0.8, 0.08, 0.7]]), red);
    round(at([[0.8, 0.08, 0.6, 0.5], [1.15, 0.13, 0.9, 0.3], [1.55, 0.23, 1, 0.2], [1.82, 0.36, 0.9, 0.3]]), white);
    round(at([[1.8, 0.355, 0.6], [1.98, 0.38], [1.98, 0.46], [1.8, 0.49]]), red);
    round(at([[1.8, 0.49, 0.9, 0.5], [1.5, 0.54, 1, 0.3], [1.05, 0.57, 0.8, 0.4], [1.0, 0.6, 0.7]]), white);
    round(at([[0.98, 0.59, 0.7], [1.12, 0.605], [1.12, 0.635], [0.95, 0.65]]), red);
    round(at([[0.95, 0.65, 0.8, 0.3], [0.98, 0.7, 1, 0.2, true], [0.76, 0.72, 0.8, 0.3], [0.56, 0.95, 1, 0.2, true], [0.62, 0.96, 1, 0.2, true], [0.62, 0.99, 1, 0.3, true], [0, 1]]), white);
    for (const a of [0.25, 0.75, 1.25, 1.75]) {
      const [c, s] = [Math.cos(a * Math.PI), Math.sin(a * Math.PI)];
      mb.tube(material, [[1.55, 0.5], [1.95, 0.53], [2.12, 0.6], [2.02, 0.68], [1.86, 0.7]].map(([d, t]) => [c * d, lerp(lid, pot, t), s * d]), [0.16, 0.19, 0.16, 0.1, 0.03], lod === 0 ? 7 : 3, { color });
    }
  }
  if (lod === 2) return;

  // Props and the ring they carry.
  const props = lod === 0 ? 20 : 12;
  const [low, high] = [gandi + 0.2, neck - 0.18];
  round([[5.75, high, 0.4, 0, true], [6.45, high, 0.6, 0.3, true], [6.45, neck + 0.05, 0.9, 0.5, true], [5.9, neck + 0.1, 0.4]], white);
  for (let k = 0; k < props; k++) {
    const a = ((k + 0.5) / props) * 2 * Math.PI;
    const [s, c] = [Math.sin(a), Math.cos(a)];
    mb.within([c, 0, s, s * 6.1, 0, 1, 0, 0, -s, 0, c, c * 6.1], () => mb.box(material, -0.14, low, -0.14, 0.14, high, 0.14, { faces: lod === 0 ? 'xXzZ' : 'xXz', color }));
  }
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4;
    const [s, c] = [Math.sin(a), Math.cos(a)].map((v) => v * 0.88);
    mb.within([c, 0, s, s * 5.6, 0, 0.88, 0, gandi + 0.26 * gap, -s, 0, c, c * 5.6], () => (lod ? guardian(mb, 'lion', 2, STONE) : roofLion(mb, STONE)));
  }
}

/** Large round ornament at the foot of the spire, over the middle projection. Kept plain. */
function medallion(mb, half, y, lod) {
  const w = half * 0.25;
  mb.box(STONE.material, -w, y, half - 0.6, w, y + 1.7, half + 0.5, { faces: 'xXyz', color: STONE.color });
  mb.box(STONE.material, -w * 0.8, y + 1.7, half - 0.8, w * 0.8, y + 2.1, half + 0.6, { faces: 'xXyYz', color: STONE.color });
  const disc = (r0, r1, out) => mb.lathe(STONE.material, [[r1, -1.2], [r1, out], [r0, out], ...(r0 ? [[r0, 0]] : [])], lod === 0 ? 24 : 12, { color: STONE.color });
  mb.within([1, 0, 0, 0, 0, 0, -1, y + 2.1 + w * 0.8, 0, 1, 0, half - 0.35], () => {
    disc(w * 0.62, w * 0.86, 0.55);
    disc(0, w * 0.62, 0.3);
    disc(0, w * 0.28, 0.6);
  });
}

/** The large flag: yellow on photographs of two days, in December 2024 and September 2026. Those on the string are red, one is yellow. */
const FLAG = 0xdaa818;

/**
 * Nila Chakra, the wheel on top, and the flag above it. The wheel faces east and west: a ring with eight spokes, flames around it and a
 * loop on top. The published 36 ft around are read as the outline over the tips of the flames, which agrees with photographs.
 */
function wheel(mb, y, lod) {
  const [reach, top] = [JAGANNATH.chakraRadius, y + JAGANNATH.chakraHeight];
  const { material, color } = WHEEL;
  const look = { color };
  const r = lod === 2 ? reach - 0.16 : 1.3;
  const cy = y + 1.68;
  const n = [28, 14, 8][lod];
  const point = (a, d) => [Math.cos(a) * d, cy + Math.sin(a) * d, 0];
  const hoop = (radius, tube, sides) => mb.tube(material, range(n + 1, (k) => point((k / n) * 2 * Math.PI, radius)), tube, sides, look);
  hoop(r, lod === 2 ? 0.16 : 0.12, lod === 0 ? 6 : 4);
  mb.tube(material, [[0, y - 0.3, 0], [0, lod === 2 ? top : cy, 0]], 0.12, 6, look);
  if (lod < 2) {
    if (lod === 0) hoop(0.34, 0.09, 5);
    for (let k = 0; k < 8; k++) mb.tube(material, [point((k * Math.PI) / 4, lod === 0 ? 0.36 : 0), point((k * Math.PI) / 4, r)], [0.06, 0.08], lod === 0 ? 5 : 3, look);
    const flames = lod === 0 ? 9 : 5;
    for (let k = 0; k <= flames; k++) {
      // All round but for the foot, where the pot is, and the top, where the loop is.
      for (const s of [1, -1]) {
        const a = Math.PI / 2 + s * (0.42 + (k / flames) * 2.2);
        mb.tube(material, [point(a, r + 0.08), point(a + s * 0.12, r + 0.3), point(a - s * 0.02, reach)], [0.075, 0.07, 0.012], lod === 0 ? 5 : 3, look);
      }
    }
    const [low, w] = [cy + r + 0.08, 0.27];
    const middle = (low + top) / 2;
    mb.tube(material, [[0.06, low, 0], [w, middle - 0.08, 0], [0.14, middle + 0.17, 0], [0, top, 0], [-0.14, middle + 0.17, 0], [-w, middle - 0.08, 0], [-0.06, low, 0]], lod === 0 ? [0.08, 0.07, 0.06, 0.03, 0.06, 0.07, 0.08] : 0.07, lod === 0 ? 5 : 3, look);
  }

  const pole = y + FLAG_POLE;
  mb.tube('metal_bare', [[0, cy, -0.16], [0, pole, -0.16]], 0.05, lod === 0 ? 6 : 3, { caps: true });
  // Plain cloth: no emblem is shown. A modelled breeze from the sea carries it to the north-north-west (local x points north, z east).
  const down = [0.92, -0.39];
  pennant(mb, lod, { at: [0, pole - 0.95, -0.16], height: 1.7, length: 4.6, towards: down, sag: 1.5, color: FLAG });
  // A string of flags that is tied down to the lid.
  const [from, to] = [[0, y + 0.5, 0], [down[0] * 5.4, TOWER.amalaka + 0.5, down[1] * 5.4]];
  const flags = lod === 2 ? 2 : 5;
  if (lod === 0) mb.tube('fabric', [from, to], 0.025, 3, { color: 0xd8c9a0 });
  for (let k = 0; k < flags; k++) {
    const p = [0, 1, 2].map((i) => lerp(from[i], to[i], (k + 0.3) / flags));
    pennant(mb, Math.max(lod, 1), { at: p, height: lod === 2 ? 2 : 1.3, length: 2.8, towards: down, sag: 1.2, color: k === 2 ? 0xd9a72c : 0xb5281c });
  }
}

/** Triangular flag, its upright edge centred at `at`, its point downwind and lower. */
function pennant(mb, lod, { at, height, length, towards, sag, color }) {
  const l = Math.hypot(...towards);
  const [dx, dz] = towards.map((v) => v / l);
  const cuts = [7, 3, 1][lod];
  const spine = range(cuts + 1, (i) => {
    const t = i / cuts;
    const wave = Math.sin(t * 7.5) * 0.17 * length * t * 0.5;
    return [at[0] + dx * t * length - dz * wave, at[1] - sag * t ** 1.4, at[2] + dz * t * length + dx * wave, (height / 2) * (1 - t)];
  });
  for (let i = 0; i < cuts; i++) {
    const [p, q] = [spine[i], spine[i + 1]];
    const corners = [[p[0], p[1] - p[3], p[2]], [q[0], q[1] - q[3], q[2]], [q[0], q[1] + q[3], q[2]], [p[0], p[1] + p[3], p[2]]];
    mb.face('fabric', q[3] < 1e-6 ? [corners[0], corners[1], corners[3]] : corners, { color });
  }
}
