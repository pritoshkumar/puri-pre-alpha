// The inner wall (Kurma Bedha) of Shree Jagannath Temple: the limit of this model. Its four gates are visibly closed and carry
// a plain notice. Nothing behind them is modelled except what rises above the wall (temple_group.js).

import { withWinding } from '../shared/polygon.js';
import { courtPlan, INNER_GATE } from './court_plan.js';
import { PRECINCT } from './facts.js';
import { moulded, offsetLine, rect, skin } from './geom.js';
import { BOARD, board, closedDoor, LIME, merlons, PAINT } from './ornament.js';
import { precinctLevels } from './precinct.js';
import { limeWear } from './wear.js';

export function buildInnerWall(work) {
  const { lod, mb } = work;
  const plan = courtPlan((id) => work.find(id));
  const level = precinctLevels(work, plan);
  const rise = PRECINCT.innerWallRise;
  const y = level.court;
  const back = offsetLine(plan.inner, -PRECINCT.innerThickness);

  // Foot, field and cornice one by one: only the wide field needs narrow columns for the runs on it.
  const pieces = lod === 0
    ? [
        [6.8, [[0.2, -0.3, 0.6, 0.9], [0.2, 0.35, 0.8, 0.6], [0.08, 0.45, 0.7, 0.6], [0.08, 0.6, 0.8, 0.4], [0, 0.7, 0.8, 0.8]]],
        [1.3, [[0, 0.7, 0.8, 0.8], [0, 1.9, 1, 0.12], [0, rise - 2.6, 1, 0.12], [0, rise - 0.75, 0.8, 0.95]]],
        [6.8, [[0, rise - 0.75, 0.8, 0.8], [0.07, rise - 0.7, 0.8, 0.6], [0.07, rise - 0.3, 1, 0.3], [0.17, rise - 0.24, 0.75, 0.5], [0.17, rise - 0.08, 1, 0.5], [0, rise, 0.9, 0.7]]],
      ]
    : [[lod === 1 ? 8 : Infinity, [[0.15, -0.3, 0.6, 0.8], [0.15, 0.45, 0.8, 0.4], [0, 0.6, 0.8, 0.3], [0, rise, 1, 0.5]]]];
  for (const [column, profile] of pieces) skin(mb, LIME.material, moulded(plan.inner, profile, { y }), { color: LIME.old, wear: limeWear('inner-wall', { column, patchy: column < 2 }) });
  mb.cap(LIME.material, [plan.inner, back.slice().reverse()], y + rise, { color: LIME.old });
  mb.walls(LIME.material, back.slice().reverse(), level.road + 6.1, y + rise, { color: LIME.old, aoBottom: 0.6 });
  // Beyond 70 m the outer wall hides all but the top of this one: a plain band stands for the battlements.
  if (lod === 0) merlons(mb, 'temple_limewash', [...plan.inner, plan.inner[0]], { y: y + rise, height: PRECINCT.innerMerlon, width: 0.62, pitch: 0.7, thickness: 0.35, uneven: true, old: 0.8, lod: 1, color: PAINT.limewash, wear: limeWear('inner-heads'), seed: 5 });
  else skin(mb, 'temple_limewash', moulded(plan.inner, [[0, rise], [0, rise + PRECINCT.innerMerlon * 0.72], [-0.35, rise + PRECINCT.innerMerlon * 0.72], [-0.35, rise]], { y }), { color: PAINT.limewash });
  plan.inner.forEach((p, i) => {
    const j = (i + 1) % plan.inner.length;
    work.solid('inner-wall', withWinding([p, plan.inner[j], back[j], back[i]]), level.road, y + rise + PRECINCT.innerMerlon);
  });

  for (const { side, innerGate: frame } of plan.gates) {
    const w = INNER_GATE.halfWidth(side);
    const out = INNER_GATE.proud;
    const top = rise + INNER_GATE.above(side);
    const color = side === 'east' ? PAINT.darkRed : PAINT.cream;
    mb.within(frame.matrix(y), () => {
      const body = lod === 0 ? [[0.12, -0.2, 0.6, 0.7], [0.12, 0.3, 1, 0.4], [0, 0.4, 0.8, 0.6], [0, 1.4, 1, 0.1], [0, top - 1.8, 1, 0.05], [0, top - 0.6, 0.9, 0.6], [0.1, top - 0.52, 0.7, 0.5], [0.1, top - 0.36, 1, 0.3], [0.24, top - 0.24, 0.7, 0.4], [0.24, top, 1, 0.3]] : [[0.1, -0.2, 0.6], [0, 0.4], [0, top]];
      skin(mb, 'plaster', moulded(rect(w - 0.12, (out + 1.5) / 2, 0, (out - 1.5) / 2), body), { color, wear: lod === 0 ? limeWear(`inner-gate-${side}`, { column: 1.6 }) : null });
      mb.cap('roof_terrace', [rect(w + 0.12, (out + 1.5) / 2 + 0.24, 0, (out - 1.5) / 2)], top, {});
      mb.within([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, out], () => closedDoor(mb, { half: side === 'east' ? 1.5 : 1.2, height: 3.2, lod, trim: PAINT.ochre }));
    });
    work.solid(`inner-gate-${side}`, rect(w, (out + 1.5) / 2, 0, (out - 1.5) / 2), level.road, y + top, frame);

    const stand = frame.at(-(w + 1.4), out + 0.3);
    mb.within(stand.matrix(y), () => board(mb, lod));
    work.solid('notice-board', rect(BOARD.width / 2, BOARD.depth / 2 + 0.05, 0, -BOARD.depth / 2 - 0.05), y, y + BOARD.foot + BOARD.height, stand);
    work.notice('innerGate', stand.x, y + BOARD.foot + BOARD.height / 2, stand.z, stand.yaw);
  }

  work.rests('inner wall, line', plan.basis.inner === 'osm' ? 'osm' : 'derived', plan.basis.inner === 'osm' ? undefined : 'no outline given: 1910 plan fitted to the outer wall');
  work.rests('inner wall, height', 'derived', '12.0 +/- 1.0 m above the road on an aerial photograph with a solved camera; no source gives it');
  work.rests('closed gates', 'modelled', 'one on each side after the 1910 plan; each closes the way');
}
