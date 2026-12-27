// The small map in the corner during the walk: north is up, the player stands in the middle. What has a name on the map stands out and
// is labelled: named streets, and landmarks whose name and place are both mapped. Mapped streets without a name are thin grey lines
// under them, called "lanes" here; they are given no name and are never pointed at. All streets are on the big map too (M).
//
// It is cheap. What lies around is picked out again only after some forty metres, and it is painted only when the player has moved
// or turned enough to be seen, a few times a second at most: never for every frame. The big map is not involved.

import { closestOnLine } from '../shared/polygon.js';
import { metresTo, namedLandmarks } from '../sim/street_label.js';
import { distanceText } from './words.js';

const COLORS = Object.freeze({ land: '#efe9dc', casing: '#8f8168', street: '#ffffff', main: '#fbe3a6', mark: '#33291f', player: '#c22f2f', halo: 'rgba(255, 252, 244, 0.95)', far: '#1f6fb2', lane: '#8e8e8a' });
const MAIN = new Set(['trunk', 'primary', 'secondary']);

/** Metres from the middle to the edge. */
export const RANGE = 180;
/** What is picked out reaches this much farther, and is picked out again after as many metres. */
const SPARE = 40;
/** Farther than this nothing is pointed at. */
const POINT = 1500;
const MOVED = 1; // metres
const TURNED = Math.PI / 90;
const STREET_NAMES = 2;
const MARK_NAMES = 3;
const LANE = 1.5; // pixels of the page, whatever the width of the street: a named one has at least 5 and an edge

/** Smallest and largest side in pixels of the page, and the share of the shorter side of the window. */
const [LEAST, MOST, SHARE] = [104, 176, 0.24];
/** A window smaller than this has no room for it beside the way and the prompt. */
const ROOM = Object.freeze({ width: 360, height: 280 });

/** Side of the map in pixels of the page; 0 where there is no room for it. */
export function sizeFor(width, height) {
  if (!(width >= ROOM.width && height >= ROOM.height)) return 0;
  return Math.round(Math.min(MOST, Math.max(LEAST, Math.min(width, height) * SHARE)));
}

const boxOf = (line) => {
  const xs = line.map((p) => p[0]);
  const zs = line.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)];
};
/** A street of the map without a name, within the model, with a line that can be drawn. Whatever is in doubt is left out. */
const isLane = (s) => s.inside === true && !s.name?.en && !s.name?.or && /^way\/\d+#/.test(s.id)
  && Array.isArray(s.line) && s.line.length > 1 && s.line.every((p) => Number.isFinite(p?.[0]) && Number.isFinite(p?.[1]));
const reaches = ([x0, z0, x1, z1], x, z, far) => x0 <= x + far && x1 >= x - far && z0 <= z + far && z1 >= z - far;
const apart = (a, b) => a[0] > b[2] || a[2] < b[0] || a[1] > b[3] || a[3] < b[1];

export class MiniMap {
  /**
   * @param {any} canvas
   * @param {{segments: any[], landmarks: any[]}} data segments of roads.json, landmarks.json
   */
  constructor(canvas, { segments, landmarks }) {
    this.canvas = canvas;
    this.context = canvas.getContext('2d');
    this.streets = segments.filter((s) => s.name?.en || s.name?.or)
      .map((s) => ({ name: s.name.en ?? s.name.or, source: s.id.split('#')[0], line: s.line, width: s.width, main: MAIN.has(s.cls), box: boxOf(s.line) }));
    this.lanes = segments.filter(isLane).map((s) => ({ id: s.id, line: s.line, box: boxOf(s.line) }));
    this.marks = namedLandmarks(landmarks);
    this.size = 0;
    this.ratio = 1;
    /** Where what lies around was picked out, and what that was. */
    this.around = { x: NaN, z: NaN, streets: [], lanes: [], lanePath: null, marks: [] };
    /** Where the player was when it was last painted. */
    this.painted = { x: NaN, z: NaN, yaw: NaN };
    /** How often it was painted and how often things were picked out. For testers. */
    this.count = { painted: 0, gathered: 0 };
  }

  /** @param {number} size pixels of the page, 0: do not paint @param {number} ratio pixels of the screen for each of them */
  resize(size, ratio = 1) {
    this.size = size;
    this.ratio = Math.min(2, Math.max(1, ratio));
    this.painted.x = NaN;
    if (!size) return;
    this.canvas.width = this.canvas.height = Math.round(size * this.ratio);
    Object.assign(this.canvas.style, { width: `${size}px`, height: `${size}px` });
  }

  /** Paint anew if there is something new to see. @param {{x: number, z: number, yaw: number}} player @returns {boolean} whether it did */
  update(player) {
    const { painted } = this;
    if (!this.size) return false;
    const turn = Math.abs(Math.atan2(Math.sin(player.yaw - painted.yaw), Math.cos(player.yaw - painted.yaw)));
    if (Math.hypot(player.x - painted.x, player.z - painted.z) < MOVED && turn < TURNED) return false;
    Object.assign(painted, { x: player.x, z: player.z, yaw: player.yaw });
    this.count.painted++;
    this.#paint(player, this.view(player));
    return true;
  }

  /**
   * What is to be seen from a place. No painting.
   * @returns {{streets: any[], lanes: Array<{id: string, line: number[][]}>, lanePath: any, names: Array<{name: string, x: number, z: number, metres: number, source: string}>, marks: any[], far: {name: string, metres: number, x: number, z: number, source: string} | null}}
   *   lanes: mapped streets without a name, lanePath: all of them as one path, null: there are none;
   *   names: each street once, at its nearest point; far: the nearest thing with a name when none is in sight
   */
  view({ x, z }) {
    const { around } = this;
    if (!(Math.hypot(x - around.x, z - around.z) < SPARE)) {
      const far = RANGE + SPARE;
      const near = this.streets.filter((s) => reaches(s.box, x, z, far));
      const lanes = this.lanes.filter((s) => reaches(s.box, x, z, far)).map(({ id, line }) => ({ id, line }));
      this.around = { x, z, streets: near.map((s) => ({ ...s, path: pathOf([s.line]) })), lanes, lanePath: lanes.length ? pathOf(lanes.map((s) => s.line)) : null, marks: this.marks.filter((m) => Math.abs(m.x - x) <= far && Math.abs(m.z - z) <= far) };
      this.count.gathered++;
    }
    const seen = ({ x: px, z: pz }) => Math.abs(px - x) <= RANGE && Math.abs(pz - z) <= RANGE;
    /** @type {Map<string, any>} */
    const names = new Map();
    for (const s of this.around.streets) {
      const at = closestOnLine(x, z, s.line);
      if (seen(at) && !(names.get(s.name)?.metres <= at.dist)) names.set(s.name, { name: s.name, x: at.x, z: at.z, metres: at.dist, source: s.source });
    }
    const byDistance = (a, b) => a.metres - b.metres || (a.source < b.source ? -1 : 1);
    const marks = this.around.marks.filter(seen).map((m) => ({ name: m.en, x: m.x, z: m.z, metres: metresTo(m, x, z), source: m.source })).sort(byDistance);
    const { streets, lanes, lanePath } = this.around;
    return { streets, lanes, lanePath, names: [...names.values()].sort(byDistance), marks, far: names.size || marks.length ? null : this.#farther(x, z) };
  }

  #farther(x, z) {
    let best = null;
    for (const s of this.streets) {
      if (!reaches(s.box, x, z, best?.metres ?? POINT)) continue;
      const at = closestOnLine(x, z, s.line);
      if (at.dist < (best?.metres ?? POINT)) best = { name: s.name, metres: at.dist, x: at.x, z: at.z, source: s.source };
    }
    for (const m of this.marks) {
      const metres = Math.hypot(m.x - x, m.z - z);
      if (metres < (best?.metres ?? POINT)) best = { name: m.en, metres, x: m.x, z: m.z, source: m.source };
    }
    return best;
  }

  #paint({ x, z, yaw }, { streets, lanePath, names, marks, far }) {
    const { context: c, size, ratio } = this;
    const half = size / 2;
    const scale = half / RANGE;
    const at = (p) => [half + (p.x - x) * scale, half + (p.z - z) * scale];
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = COLORS.land;
    c.fillRect(0, 0, size * ratio, size * ratio);
    const s = scale * ratio;
    c.setTransform(s, 0, 0, s, half * ratio - x * s, half * ratio - z * s);
    c.lineJoin = c.lineCap = 'round';
    if (lanePath) {
      c.strokeStyle = COLORS.lane;
      c.lineWidth = LANE / scale;
      c.stroke(lanePath);
    }
    for (const edge of [true, false]) for (const { path, width, main } of streets) {
      c.strokeStyle = edge ? COLORS.casing : main ? COLORS.main : COLORS.street;
      c.lineWidth = Math.max(width, 5 / scale) + (edge ? 2 / scale : 0);
      c.stroke(path);
    }
    c.setTransform(ratio, 0, 0, ratio, 0, 0);

    // Names keep clear of the player, of the N and of each other.
    c.textBaseline = 'middle';
    c.textAlign = 'left';
    c.font = '600 12px system-ui, sans-serif';
    const taken = [[half - 11, half - 13, half + 11, half + 12], [half - 9, 0, half + 9, 17]];
    const label = (name, px, py) => {
      const text = this.#fit(name, size - 8);
      const wide = c.measureText(text).width;
      const left = Math.min(size - 4 - wide, Math.max(4, px - wide / 2));
      for (const dy of [0, 15, -15, 30, -30]) {
        const y = Math.min(size - 9, Math.max(9, py + dy));
        const box = [left - 2, y - 7, left + wide + 2, y + 7];
        if (taken.some((t) => !apart(t, box))) continue;
        taken.push(box);
        c.strokeStyle = COLORS.halo;
        c.lineWidth = 3.5;
        c.strokeText(text, left, y);
        c.fillText(text, left, y);
        return;
      }
    };
    c.fillStyle = COLORS.mark;
    for (const m of marks) {
      const [px, py] = at(m);
      c.beginPath();
      c.arc(px, py, 3, 0, 7);
      c.fill();
    }
    for (const n of names.slice(0, STREET_NAMES)) label(n.name, ...at(n));
    for (const m of marks.slice(0, MARK_NAMES)) label(m.name, at(m)[0], at(m)[1] - 11);
    if (far) this.#pointAt(c, far, Math.atan2(far.x - x, z - far.z), half, label);

    c.fillStyle = COLORS.mark;
    c.textAlign = 'center';
    c.fillText('N', half, 9);
    this.#player(c, half, yaw);
  }

  /** An arrow at the edge towards something out of sight, and what it is. */
  #pointAt(c, far, bearing, half, label) {
    const edge = (half - 10) / Math.max(Math.abs(Math.sin(bearing)), Math.abs(Math.cos(bearing)));
    c.save();
    c.translate(half + Math.sin(bearing) * edge, half - Math.cos(bearing) * edge);
    c.rotate(bearing);
    c.fillStyle = COLORS.far;
    c.beginPath();
    c.moveTo(0, -7);
    c.lineTo(6, 6);
    c.lineTo(-6, 6);
    c.closePath();
    c.fill();
    c.restore();
    c.fillStyle = COLORS.mark;
    // Two lines on the side where the arrow is not.
    const y = Math.cos(bearing) > 0 ? half * 1.6 : half * 0.45;
    label(far.name, half, y);
    label(distanceText(far.metres), half, y + 15);
  }

  #player(c, half, yaw) {
    c.save();
    c.translate(half, half);
    c.rotate(-yaw); // canvas angles grow clockwise, view yaw to the left; both start at north
    c.fillStyle = COLORS.player;
    c.strokeStyle = '#ffffff';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(0, -10);
    c.lineTo(7, 8);
    c.lineTo(0, 4);
    c.lineTo(-7, 8);
    c.closePath();
    c.stroke();
    c.fill();
    c.restore();
  }

  /** A name that is too long for the map loses its end, and says so. */
  #fit(name, room) {
    const { context: c } = this;
    if (c.measureText(name).width <= room) return name;
    let n = name.length;
    while (n > 1 && c.measureText(`${name.slice(0, n)}…`).width > room) n--;
    return `${name.slice(0, n).trimEnd()}…`;
  }
}

function pathOf(lines) {
  const path = new Path2D();
  for (const line of lines) line.forEach(([x, z], i) => (i ? path.lineTo(x, z) : path.moveTo(x, z)));
  return path;
}
