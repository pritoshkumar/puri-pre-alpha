// The map: real streets, water, beach, landmarks, the place of the player and the way to the destination. Choosing a place
// asks for directions to it. It never moves the player.

import { MapDetails, mappedAreas } from './map_details.js';

const COLORS = Object.freeze({
  land: '#efe9dc', sea: '#a9cbd8', beach: '#ecdfb6', water: '#a9cbd8', green: '#cddab4', court: '#e3cfae', corridor: '#e6dcc6', house: '#d8cdb9',
  casing: '#b9ac94', street: '#ffffff', main: '#fbe3a6', path: '#c9a26b', rail: '#726b60', flyover: '#d0a76c', wall: '#8a6142', closed: 'rgba(178, 74, 52, 0.16)', limit: '#7a5b4b',
  route: '#1f6fb2', player: '#c22f2f', text: '#33291f', halo: 'rgba(255, 252, 244, 0.92)',
});
const GREEN = new Set(['leisure=park', 'leisure=garden']);
const MAIN = new Set(['trunk', 'primary', 'secondary']);
const PATHS = new Set(['footway', 'path', 'steps', 'pedestrian']);

const NEAREST = 0.12; // old nominal minimum; actual city fit can be smaller on a narrow display
const FARTHEST = 6;
const CLICK = 5; // pixels the pointer may move during a click
const ON_LABEL = 16; // pixels from the dot of a place

/** Lines or rings as one path in world coordinates. */
function pathOf(lines, closed) {
  const path = new Path2D();
  for (const line of lines) {
    line.forEach(([x, z], i) => (i ? path.lineTo(x, z) : path.moveTo(x, z)));
    if (closed) path.closePath();
  }
  return path;
}

export class MapView {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {object} data
   * @param {any[]} data.segments of roads.json
   * @param {any[]} data.areas @param {any} data.coast @param {Array<[number, number]>} data.ring limit of the model
   * @param {Array<{polygons: any[]}>} data.closed ground closed to vehicles at present
   * @param {Array<{name: string, x: number, z: number, major?: boolean}>} data.places
   * @param {(place: {x: number, z: number, name: string | null}) => void} onPick
   */
  constructor(canvas, { segments, flyovers=[],tracks=[],walls=[],areas, coast, closed, ring, places, details = null }, onPick) {
    this.canvas = canvas;
    this.context = canvas.getContext('2d');
    this.places = places;
    this.onPick = onPick;
    this.details = details ? new MapDetails({...details,areas:mappedAreas(areas)}) : null;
    this.x = 0;
    this.z = 0;
    this.scale = 1;
    this.fitted = false;
    this.routeFitted = false;
    this.bounds = { x0: Math.min(...ring.map(p=>p[0])), x1: Math.max(...ring.map(p=>p[0])), z0: Math.min(...ring.map(p=>p[1])), z1: Math.max(...ring.map(p=>p[1])) };
    this.roadLabels = [];
    const named = new Map();
    for(const s of segments){
      const name=s.name?.en || s.name?.or;
      if(!name || PATHS.has(s.cls) || s.line.length<2) continue;
      let longest=0, point=null;
      for(let i=1;i<s.line.length;i++){
        const a=s.line[i-1],b=s.line[i],len=Math.hypot(b[0]-a[0],b[1]-a[1]);
        if(len>longest){longest=len;point=[(a[0]+b[0])/2,(a[1]+b[1])/2]}
      }
      if(!point) continue;
      let list=named.get(name);if(!list)named.set(name,list=[]);
      list.push({name,x:point[0],z:point[1],major:MAIN.has(s.cls),length:longest});
    }
    this.roadLabels=[...named.values()];
    /** What moves: set before draw(). @type {{player: {x: number, z: number, yaw: number}, route: any, target: any}} */
    this.moment = { player: { x: 0, z: 0, yaw: 0 }, route: null, target: null };

    const areasOf = (test) => pathOf(areas.filter(test).flatMap((a) => a.rings), true);
    this.fills = [
      [pathOf(coast.sea.flat(), true), COLORS.sea],
      [pathOf(coast.beach.flat(), true), COLORS.beach],
      [areasOf((a) => GREEN.has(a.kind)), COLORS.green],
      [areasOf((a) => a.kind === 'corridor' || a.kind === 'forecourt'), COLORS.corridor],
      [areasOf((a) => a.kind === 'precinct_court'), COLORS.court],
      [areasOf((a) => a.kind === 'natural=water'), COLORS.water],
    ];
    // Exact OSM pool outlines are already in areas.json; map them as water without altering 3D terrain.
    const pools=areas.filter(a=>a.kind==='leisure=swimming_pool'&&a.src==='osm');
    if(pools.length)this.fills.push([pathOf(pools.flatMap(a=>a.rings),true),COLORS.water]);
    // Separate mapped line categories deliberately retain exact vertex order and source IDs.
    this.mappedLines={tracks:tracks.filter(t=>t.src==='osm'),flyovers:flyovers.slice(),walls:walls.filter(t=>t.src==='osm')};
    this.trackPath=this.mappedLines.tracks.length?pathOf(this.mappedLines.tracks.map(t=>t.line),false):null;
    this.wallPath=this.mappedLines.walls.length?new Path2D():null; if(this.wallPath)for(const t of this.mappedLines.walls){t.line.forEach(([x,z],i)=>i?this.wallPath.lineTo(x,z):this.wallPath.moveTo(x,z));if(t.closed)this.wallPath.closePath();}
    this.flyoverPaths=this.mappedLines.flyovers.map(t=>({id:t.id,path:pathOf([t.line],false),width:t.width}));
    this.closed = pathOf(closed.flatMap((z) => z.polygons.flat()), true);
    this.limit = pathOf([ring], true);
    // Streets of similar width share a stroke; paths are thin and brown.
    const groups = new Map();
    for (const s of segments) {
      const kind = PATHS.has(s.cls) ? 'path' : MAIN.has(s.cls) ? 'main' : 'street';
      const key = `${kind} ${Math.max(2, Math.round(s.width / 2) * 2)}`;
      groups.set(key, [...(groups.get(key) ?? []), s.line]);
    }
    const order = ['path', 'street', 'main'];
    this.streets = [...groups]
      .map(([key, lines]) => ({ kind: key.split(' ')[0], width: Number(key.split(' ')[1]), path: pathOf(lines, false) }))
      .sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || a.width - b.width);
    this.#listen();
  }

  #listen() {
    const { canvas } = this;
    let held = null;
    const at = (e) => {
      const box = canvas.getBoundingClientRect();
      return [e.clientX - box.left, e.clientY - box.top];
    };
    canvas.addEventListener('pointerdown', (e) => {
      if (held || e.isPrimary === false || e.button !== 0) return;
      // Only one left-button mouse or primary finger/stylus owns a gesture. A second contact cannot pick or cancel it.
      canvas.setPointerCapture?.(e.pointerId);
      held = { id: e.pointerId, from: at(e), last: at(e), moved: false };
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!held || e.pointerId !== held.id) return;
      const [px, pz] = at(e);
      held.moved ||= Math.hypot(px - held.from[0], pz - held.from[1]) > CLICK;
      if (held.moved) this.#shift(held.last[0] - px, held.last[1] - pz);
      held.last = [px, pz];
    });
    canvas.addEventListener('pointerup', (e) => {
      if (!held || e.pointerId !== held.id) return;
      const click=!held.moved && e.button===0;
      held=null;
      if(click)this.pick(...at(e));
    });
    const cancel=e=>{if(held?.id===e.pointerId)held=null;};
    canvas.addEventListener('pointercancel',cancel);
    canvas.addEventListener('contextmenu',e=>e.preventDefault());
    canvas.addEventListener('lostpointercapture',cancel);
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.zoom(Math.exp(-e.deltaY * 0.0015), ...at(e));
    }, { passive: false });
    canvas.addEventListener('keydown', (e) => {
      const step = 60;
      const act = {
        ArrowLeft: () => this.#shift(-step, 0), ArrowRight: () => this.#shift(step, 0), ArrowUp: () => this.#shift(0, -step), ArrowDown: () => this.#shift(0, step),
        '+': () => this.zoom(1.4), '=': () => this.zoom(1.4), '-': () => this.zoom(1 / 1.4),
        Home: () => this.fitCity(), '0': () => this.fitCity(),
        Enter: () => this.pick(canvas.clientWidth / 2, canvas.clientHeight / 2),
      }[e.key];
      if (!act || e.altKey || e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      if(e.repeat && ['Enter','Home','0'].includes(e.key))return;
      act();
    });
  }

  #shift(px, pz) {
    this.fitted = false;
    this.routeFitted = false;
    this.x += px / this.scale;
    this.z += pz / this.scale;
    this.#boundCenter();
    this.draw();
  }

  /** Zoom around a point of the canvas, by default its middle. */
  zoom(factor, px = this.canvas.clientWidth / 2, pz = this.canvas.clientHeight / 2) {
    const [x, z] = this.worldAt(px, pz);
    this.fitted = false;
    this.routeFitted = false;
    this.scale = Math.min(FARTHEST, Math.max(this.#minScale(), this.scale * factor));
    this.x = x - (px - this.canvas.clientWidth / 2) / this.scale;
    this.z = z - (pz - this.canvas.clientHeight / 2) / this.scale;
    this.#boundCenter();
    this.draw();
  }

  worldAt(px, pz) {
    return [this.x + (px - this.canvas.clientWidth / 2) / this.scale, this.z + (pz - this.canvas.clientHeight / 2) / this.scale];
  }

  toCanvas(x, z) {
    return [(x - this.x) * this.scale + this.canvas.clientWidth / 2, (z - this.z) * this.scale + this.canvas.clientHeight / 2];
  }

  /** The place under a point of the canvas: a named one if its dot is close, otherwise the spot itself. */
  pick(px, pz) {
    let best = null;
    for (const p of this.places) {
      if (!p.major && this.scale < 0.35) continue;
      const [x, z] = this.toCanvas(p.x, p.z);
      const d = Math.hypot(x - px, z - pz);
      if (d < ON_LABEL && d < (best?.d ?? Infinity)) best = { d, p };
    }
    const [x, z] = this.worldAt(px, pz);
    this.details?.describeAt(x,z,this.scale);
    this.onPick(best ? { id: best.p.id, x: best.p.x, z: best.p.z, name: best.p.name } : { x, z, name: null });
  }

  #fitScale(bounds) {
    const w=Math.max(1,this.canvas.clientWidth),h=Math.max(1,this.canvas.clientHeight);
    const pad=Math.min(38, Math.max(8,Math.min(w,h)*.07));
    return Math.max(.0001,Math.min(FARTHEST,(Math.max(1,w-2*pad))/(Math.max(1,bounds.x1-bounds.x0)),(Math.max(1,h-2*pad))/(Math.max(1,bounds.z1-bounds.z0))));
  }

  #minScale(){return Math.min(NEAREST,this.#fitScale(this.bounds));}
  #boundCenter(){const b=this.bounds;this.x=Math.max(b.x0,Math.min(b.x1,this.x));this.z=Math.max(b.z0,Math.min(b.z1,this.z));}

  /** Start at the whole mapped city, irrespective of a saved destination. */
  open(moment) { this.details?.setActive(true); this.moment=moment; this.fitCity(); }
  close(){ this.details?.setActive(false); }
  toggleDetails(){ if(!this.details)return false;this.details.setEnabled(!this.details.enabled);this.draw();return this.details.enabled; }
  detailView(){return {x:this.x,z:this.z,scale:this.scale,width:this.canvas.clientWidth,height:this.canvas.clientHeight};}

  fitCity(){const b=this.bounds;this.x=(b.x0+b.x1)/2;this.z=(b.z0+b.z1)/2;this.scale=this.#fitScale(b);this.fitted=true;this.routeFitted=false;this.draw();}

  centerPlayer(){this.fitted=false;this.routeFitted=false;this.x=this.moment.player.x;this.z=this.moment.player.z;this.scale=Math.max(this.#minScale(),.7);this.#boundCenter();this.draw();}

  fitRoute(){const {player,route}=this.moment;if(!route?.line?.length){this.centerPlayer();return;}
    const xs=[player.x,...route.line.map(p=>p[0])],zs=[player.z,...route.line.map(p=>p[1])];
    const b={x0:Math.min(...xs)-20,x1:Math.max(...xs)+20,z0:Math.min(...zs)-20,z1:Math.max(...zs)+20};
    this.x=(b.x0+b.x1)/2;this.z=(b.z0+b.z1)/2;this.scale=Math.max(this.#minScale(),Math.min(2,this.#fitScale(b)));this.fitted=false;this.routeFitted=true;this.#boundCenter();this.draw();
  }

  resize(){if(this.fitted)this.fitCity();else if(this.routeFitted)this.fitRoute();else {this.scale=Math.max(this.#minScale(),this.scale);this.#boundCenter();this.draw();}}

  draw() {
    const { canvas, context: c, scale } = this;
    const ratio = globalThis.devicePixelRatio || 1;
    const [w, h] = [Math.round(canvas.clientWidth * ratio), Math.round(canvas.clientHeight * ratio)];
    if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h });
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = COLORS.land;
    c.fillRect(0, 0, w, h);
    const s = scale * ratio;
    c.setTransform(s, 0, 0, s, w / 2 - this.x * s, h / 2 - this.z * s);
    c.lineJoin = c.lineCap = 'round';
    for (const [path, color] of this.fills) {
      c.fillStyle = color;
      c.fill(path, 'evenodd');
    }
    if(this.details?.enabled){this.details.prepare(this.detailView(),()=>this.draw());this.details.drawBuildings(c,scale);this.details.drawAreas(c,scale);}
    // Real widths, but never thinner than can be seen.
    const least = (metres, pixels) => Math.max(metres, (pixels * ratio) / s);
    // Railway lines are mapped centerlines, not a claim about actual track gauge.
    if(this.trackPath){c.strokeStyle=COLORS.rail;c.lineWidth=least(0,1.8);c.setLineDash([least(0,5),least(0,3)]);c.stroke(this.trackPath);c.setLineDash([]);}
    for (const { path, kind, width } of this.streets) {
      if (kind === 'path') continue;
      c.strokeStyle = COLORS.casing;
      c.lineWidth = least(width + 1.5, kind === 'main' ? 4 : 1.6);
      c.stroke(path);
    }
    for (const { path, kind, width } of this.streets) {
      c.strokeStyle = COLORS[kind];
      c.lineWidth = least(width, kind === 'main' ? 2.6 : 0.8);
      c.stroke(path);
    }
    // Flyovers are separate stored road segments, drawn on top of at-grade transport lines.
    for(const {path,width}of this.flyoverPaths){c.strokeStyle=COLORS.casing;c.lineWidth=least(width+1.5,4);c.stroke(path);c.strokeStyle=COLORS.flyover;c.lineWidth=least(width,2.6);c.stroke(path);}
    // Source wall outline is not a navigational restriction; current gates/colliders stay as before.
    if(this.wallPath){c.strokeStyle=COLORS.wall;c.lineWidth=least(0,2);c.stroke(this.wallPath);}
    c.fillStyle = COLORS.closed;
    c.fill(this.closed, 'evenodd');
    c.strokeStyle = COLORS.limit;
    c.lineWidth = least(0, 1.5);
    c.setLineDash([least(0, 6), least(0, 5)]);
    c.stroke(this.limit);
    c.setLineDash([]);
    if (this.moment.route) {
      c.strokeStyle = COLORS.route;
      c.lineWidth = least(3, 4);
      c.globalAlpha = 0.8;
      c.stroke(pathOf([this.moment.route.line], false));
      c.globalAlpha = 1;
    }
    c.setTransform(ratio, 0, 0, ratio, 0, 0);
    if(this.details?.enabled)this.details.drawDots(c,(x,z)=>this.toCanvas(x,z));
    this.#marks(c);
  }

  #marks(c) {
    const { player, target } = this.moment;
    c.textBaseline = 'middle';
    c.lineJoin = 'round';
    const [youX,youZ]=this.toCanvas(player.x,player.z);
    const taken = [[youX-12,youZ-14,youX+12,youZ+14]];
    for (const p of this.places) {
      if (!p.major && this.scale < 0.35) continue;
      const [x, z] = this.toCanvas(p.x, p.z);
      if(x<0 || z<0 || x>this.canvas.clientWidth || z>this.canvas.clientHeight) continue;
      c.fillStyle = COLORS.text;
      c.beginPath();
      c.arc(x, z, 3.5, 0, 7);
      c.fill();
      c.font = `${p.major ? 600 : 400} ${this.canvas.clientWidth<550?11:13}px system-ui, sans-serif`;
      const shortNames={ 'lion-gate':'Jagannath Temple', 'puri-station':'Railway station', 'golden-beach':'Niladri Beach', 'atharanala-bridge':'Atharanala Bridge', start:'Market Square' };
      const label=this.canvas.clientWidth<550 ? shortNames[p.id]??p.name : p.name;
      const wide=c.measureText(label).width;
      const positions=[[x+9,z],[x-wide-9,z],[x+9,z-15],[x-wide-9,z+15],[x-wide/2,z-16],[x-wide/2,z+16],[x+9,z+30],[x-wide-9,z-30]];
      const slot=positions.find(([a,b])=>a>=4&&a+wide<=this.canvas.clientWidth-4&&b>=10&&b<=this.canvas.clientHeight-10&&!taken.some(t=>a<t[2]&&a+wide>t[0]&&b-8<t[3]&&b+8>t[1]));
      if(!slot)continue;
      taken.push([slot[0],slot[1]-8,slot[0]+wide,slot[1]+8]);
      c.strokeStyle=COLORS.halo;c.lineWidth=4;c.strokeText(label,...slot);c.fillText(label,...slot);
    }
    // Actual mapped road names only; one label per named road, avoid landmark labels and canvas clipping.
    c.font='600 11px system-ui, sans-serif';
    const mobileRoads=new Set(['Grand Road','Marine Drive Road','VIP Road','Station Road','Bhubaneswar Puri Highway']);
    const labels=this.roadLabels.map(list=>list.filter(p=>(this.scale>=.35||p.major)&&(this.canvas.clientWidth>=550||this.scale>=.35||mobileRoads.has(p.name))).map(p=>({...p,xy:this.toCanvas(p.x,p.z)})).filter(p=>p.xy[0]>12&&p.xy[1]>12&&p.xy[0]<this.canvas.clientWidth-12&&p.xy[1]<this.canvas.clientHeight-12).sort((a,b)=>b.length-a.length)).filter(list=>list.length).sort((a,b)=>b[0].length-a[0].length);
    for(const list of labels){
      for(const p of list){const [x,z]=p.xy;const w=c.measureText(p.name).width;const slots=[[x-w/2,z-9],[x-w/2,z+10]];
        const ok=slots.find(([a,b])=>a>=4&&a+w<=this.canvas.clientWidth-4&&b>=8&&b<=this.canvas.clientHeight-8&&!taken.some(t=>a<t[2]&&a+w>t[0]&&b-7<t[3]&&b+7>t[1]));
        if(!ok)continue; const [bx,by]=ok;taken.push([bx,by-7,bx+w,by+7]);c.fillStyle='#63502c';c.strokeStyle=COLORS.halo;c.lineWidth=3;c.strokeText(p.name,bx,by);c.fillText(p.name,bx,by);break;
      }
    }
    if(this.details?.enabled)this.details.drawLabels(c,(x,z)=>this.toCanvas(x,z),this.detailView(),taken);
    if (target) {
      const [x, z] = this.toCanvas(target.x, target.z);
      c.strokeStyle = COLORS.route;
      c.lineWidth = 3;
      c.beginPath();
      c.arc(x, z, 8, 0, 7);
      c.stroke();
    }
    // Metric scale, kept small and in the map margin. Geography is in metres.
    const rough=100/this.scale,base=10**Math.floor(Math.log10(rough));
    const step=[1,2,5,10].filter(n=>n*base<=rough).at(-1)*base;
    const px=step*this.scale, bottom=this.canvas.clientHeight-12;
    c.save();c.fillStyle='rgba(255,252,244,.88)';c.fillRect(8,bottom-26,Math.max(58,px+18),32);
    c.strokeStyle=COLORS.text;c.lineWidth=2;c.beginPath();c.moveTo(16,bottom-3);c.lineTo(16+px,bottom-3);c.moveTo(16,bottom-7);c.lineTo(16,bottom+1);c.moveTo(16+px,bottom-7);c.lineTo(16+px,bottom+1);c.stroke();
    c.fillStyle=COLORS.text;c.font='600 11px system-ui, sans-serif';c.fillText(step>=1000?`${step/1000} km`:`${step} m`,16,bottom-16);c.restore();
    const [x, z] = this.toCanvas(player.x, player.z);
    c.save();
    c.translate(x, z);
    c.rotate(-player.yaw); // canvas angles grow clockwise, view yaw to the left; both start at north
    c.fillStyle = COLORS.player;
    c.strokeStyle = '#ffffff';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(0, -12);
    c.lineTo(8, 9);
    c.lineTo(0, 5);
    c.lineTo(-8, 9);
    c.closePath();
    c.stroke();
    c.fill();
    c.restore();
  }
}
