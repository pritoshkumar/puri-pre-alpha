// People waiting in line at the gate of the temple: two abreast along the foot of the wall, loosely. The way into the gate
// and the open ground before it stay free. MODELLED: that there is a line, how long it is and how fast it moves.
//
// Nothing of what they wait for is shown: whoever has reached the gate walks through it into the precinct and goes on there
// like everybody else.

import { span } from './mathx.js';

const ROW = 0.82; // metres from row to row
const TIGHT = 0.76; // the least from each one to the one before him, where the line bends
const ABREAST = 0.34; // from the middle of the line to each of the two
const BESIDE = 1.95; // from the axis of the gate to the first row: the gate itself stays free
const SLOPE = 0.4; // how sharply the line may bend where the wall springs forward or back: nobody is to walk round a corner
const MOST = 44; // rows
const STRIDE = 0.041; // in which the next row is looked for
/** From the wall to the middle of the line, more than a body needs to stand there. */
const FROM_WALL = 0.56;

export class Queue {
  /**
   * @param {{x: number, z: number, outX: number, outZ: number, edge: number, dir: 1 | -1}} gate
   *   its mouth, the direction out of it, and the edge of the walking network that leads in
   */
  constructor(gate) {
    this.gate = gate;
    /** Middle of each row from the gate on, and which way one looks there. @type {Array<{x: number, z: number, yaw: number}>} */
    this.rows = [];
    this.laid = false;
    /** Who waits, from the front to the back; a child held by the hand is not listed, but takes up a place. @type {number[]} */
    this.line = [];
    /** On which side of the line each of them stands: 0 on the right, 1 on the left. @type {Map<number, 0 | 1>} */
    this.side = new Map();
    /** Time at which the next may go in. */
    this.next = 0;
    this.length = 0; // how long it is to be at present, in people
    this.taken = 0; // how long it is
    this.last = 0; // the first row behind it
    this.filling = false; // while those come who have been there before the player
    this.failed = 0; // times that there was no room at its end; from `retry` on somebody tries again
    this.retry = 0;
  }

  /**
   * Find out where the line can stand, on the side of the gate where there is more room.
   * @param {import('./walls.js').Walls} walls
   */
  lay(walls, allowed = () => true, connect = () => true) {
    const { gate } = this;
    if (this.laid || ![0, 20, -20, 38, -38].every((s) => walls.knows(gate.x + gate.outX * 2 - gate.outZ * s, gate.z + gate.outZ * 2 + gate.outX * s))) return this.laid;
    const sides = [1, -1].map((side) => this.#along(walls, side, allowed, connect));
    this.rows = sides[0].length >= sides[1].length ? sides[0] : sides[1];
    this.laid = true;
    return true;
  }

  #along(walls, side, allowed, connect) {
    const { gate } = this;
    const { outX: ox, outZ: oz } = gate;
    const [tx, tz] = [-oz * side, ox * side]; // along the wall
    /** Distance of the wall behind the line through the mouth, negative inside of it. */
    const wall = [];
    for (let r = 0; r < MOST; r++) {
      const s = BESIDE + r * ROW;
      let d = 7;
      const [bx, bz] = [gate.x + tx * s, gate.z + tz * s];
      if (!walls.knows(bx+ox*d,bz+oz*d) || !Number.isFinite(walls.floorAt(bx + ox * d, bz + oz * d))) break;
      while (d > -14 && walls.knows(bx+ox*(d-.12),bz+oz*(d-.12)) && Number.isFinite(walls.floorAt(bx + ox * (d - 0.12), bz + oz * (d - 0.12)))) d -= 0.12;
      wall.push(d);
    }
    // Close to the wall, but in one line with those before and behind.
    for (let r = 1; r < wall.length; r++) wall[r] = Math.max(wall[r], wall[r - 1] - SLOPE * ROW);
    for (let r = wall.length - 2; r >= 0; r--) wall[r] = Math.max(wall[r], wall[r + 1] - SLOPE * ROW);
    const line = wall.map((d, r) => {
      const s = BESIDE + r * ROW;
      return [gate.x + tx * s + ox * (d + FROM_WALL), gate.z + tz * s + oz * (d + FROM_WALL)];
    });
    // Along the line itself, which is longer than the wall where it bends: the next row where both have room behind those before
    // them. Round corners a row needs a little more room than the wall alone tells; where there is none, a gap is left.
    const cum = [0];
    for (let r = 1; r < line.length; r++) cum.push(cum[r - 1] + span(line[r][0] - line[r - 1][0], line[r][1] - line[r - 1][1]));
    const long = cum.at(-1);
    const at = (s) => {
      let r = 1;
      while (r < line.length - 1 && cum[r] < s) r++;
      const t = Math.max(0, Math.min(1, (s - cum[r - 1]) / Math.max(1e-6, cum[r] - cum[r - 1])));
      return [line[r - 1][0] + (line[r][0] - line[r - 1][0]) * t, line[r - 1][1] + (line[r][1] - line[r - 1][1]) * t];
    };
    const pair = ({ x, z, yaw }) => [1, -1].map((k) => [x + Math.cos(yaw) * ABREAST * k, z - Math.sin(yaw) * ABREAST * k]);
    // Not up on the foot of the wall either.
    const free = (row) => {
      const x0=row.x+ox*1.2,z0=row.z+oz*1.2;
      if(!walls.knows(x0,z0))return false;
      const y = walls.floorAt(x0,z0);
      return pair(row).every(([x, z]) => walls.knows(x,z) && allowed(x,z,0.38) && Math.abs(walls.floorAt(x, z) - y) < 0.12);
    };
    const runs = [];
    let rows = [],last = null;
    for (let s = 0; line.length > 1 && s < long && rows.length < MOST; s += STRIDE) {
      const [x, z] = at(s);
      // Bends are turned gradually.
      const [ax, az] = at(Math.max(0, s - 0.6));
      const [bx, bz] = at(Math.min(long, s + 0.6));
      const row = { x, z, yaw: Math.atan2(ax - bx, az - bz) };
      let room = false;
      for (let t = 0; t < 12 && !(room = free(row)); t++) {
        row.x += ox * 0.12;
        row.z += oz * 0.12;
      }
      if (!room) continue;
      const places = pair(row);
      if (last && (span(row.x - last.row.x, row.z - last.row.z) < ROW - 1e-6 || places.some(([px, pz], k) => span(px - last.places[k][0], pz - last.places[k][1]) < TIGHT))) continue;
      // The waiting line cannot skip across a pedestrian through corridor.
      // Use one contiguous stretch with both walking lanes outside it.
      if(last && (span(row.x-last.row.x,row.z-last.row.z)>ROW*2 ||
          places.some(([px,pz],k)=>!connect(last.places[k][0],last.places[k][1],px,pz,0.46)))) {
        runs.push(rows);rows=[];last=null;
      }
      rows.push(row);
      last = { row, places };
    }
    runs.push(rows);
    return runs.reduce((best,run)=>run.length>best.length?run:best,[]);
  }

  /** Does somebody standing here stand in the line's way? */
  near(x, z, room) {
    return this.rows.some((r) => (r.x - x) ** 2 + (r.z - z) ** 2 < room * room);
  }

  /** Actual contiguous two-abreast waiting lane, distinct from the public gate through-path.
   * Reserve its standing footprint against unrelated seated/staying/posted groups, not walkers.
   */
  occupies(x,z,r=0.22) {
    if(!this.laid||!this.rows.length)return false;
    const margin=ABREAST+0.34+r;
    for(let i=0;i<this.rows.length;i++){
      const a=this.rows[i],b=this.rows[Math.min(i+1,this.rows.length-1)];
      const dx=b.x-a.x,dz=b.z-a.z,den=dx*dx+dz*dz;
      const t=den>1e-9?Math.max(0,Math.min(1,((x-a.x)*dx+(z-a.z)*dz)/den)):0;
      if(span(x-a.x-t*dx,z-a.z-t*dz)<margin)return true;
    }
    return false;
  }

  /** How many people there is room for. */
  get room() {
    return this.rows.length * 2;
  }

  /**
   * Everybody's place, front to back. Each keeps to his side of the line, so that nobody has to cross over when it moves on.
   * @param {(i: number) => boolean} pair does this person hold a child by the hand?
   * @param {(i: number) => number} odd a number of 0..1 that belongs to the person
   * @param {(i: number, x: number, z: number, yaw: number) => void} put
   */
  preview(line, pair, odd) {
    const side = new Map(), next=[0,0], spots=[];
    for(const i of line) {
      const two=pair(i);
      let left=two?0:this.side.get(i)??(next[1]<next[0]?1:0);
      if(!two&&next[left]>=this.rows.length)left=1-left;
      const r=two?Math.max(next[0],next[1]):next[left];
      if(r>=this.rows.length)return null; // never stack overflow at the last row
      next[left]=r+1;if(two)next[1]=r+1;side.set(i,left);
      const row=this.rows[r],o=odd(i);
      const lat=(left?ABREAST:-ABREAST)+(two?0:(o-0.5)*0.12);
      const lon=(((o*7)%1)-0.5)*0.24;
      const [s,c]=[Math.sin(row.yaw),Math.cos(row.yaw)];
      spots.push({i,x:row.x+c*lat+s*lon,z:row.z-s*lat+c*lon,yaw:row.yaw+(((o*13)%1)-0.5)*0.5});
    }
    return {side,spots,taken:next[0]+next[1],last:Math.max(next[0],next[1])};
  }

  arrange(pair,odd,put) {
    const plan=this.preview(this.line,pair,odd);
    if(!plan)return false;
    this.side=plan.side;this.taken=plan.taken;this.last=plan.last;
    for(const {i,x,z,yaw} of plan.spots)put(i,x,z,yaw);
    return true;
  }
}
