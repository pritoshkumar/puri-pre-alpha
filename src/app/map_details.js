// Optional map-only view of exact source-linked footprint and POI data. No world/route/save mutation.
// Never fetch city-wide on zoom-out. No added buildings or inferred names; source metadata only.
import { bounds, closestOnLine, pointInPolygon } from '../shared/polygon.js';
import { holdCoastalVolume } from '../arch/coastal_hold.js';
import { mapTags } from './map_tags.js';
import { WORLD } from '../shared/world_config.js';
export const DETAIL_LIMITS = Object.freeze({ minScale: .65, tiles: 36, cache: 48, inFlight: 4, buildings: 1800, points: 120, labels: 24 });
const C = { osm: '#a18f7c', aerial: '#9aacc0', held: '#b77b2c', poi: '#32717d' };
const box = (v) => ({ minX: v.x-v.width/(2*v.scale), maxX: v.x+v.width/(2*v.scale), minZ: v.z-v.height/(2*v.scale), maxZ: v.z+v.height/(2*v.scale) });
const overlap = (a,b) => a.minX<=b.maxX && a.maxX>=b.minX && a.minZ<=b.maxZ && a.maxZ>=b.minZ;
const sourcedBuilding = b => typeof b.id==='string' && /^(way|relation)\/\d+(#\d+)?$/.test(b.id) && b.src==='osm' || typeof b.id==='string' && /^overture\/[\da-f-]+(#\d+)?$/.test(b.id) && /^overture:(osm|microsoft|google_open_buildings)$/.test(b.src);
const sourcedPoint = p => p.src==='osm' && /^node\/\d+$/.test(p.id) && Number.isFinite(p.x) && Number.isFinite(p.z);
const groupOf = b => holdCoastalVolume(b) ? 'held' : b.src==='osm' ? 'osm' : 'aerial';
const placeName = p => p.name?.en ?? p.name?.or ?? null;
// Exactly the OSM polygons of areas.json that no other map layer shows. Outline only: they overlap each other and other layers.
export const MAPPED_AREA_IDS = Object.freeze(['way/84730844','way/90630328','way/90630352','way/90630377','way/111810053','way/323884642','way/396729894','way/657874438','way/719282177','way/719282179','way/746288615','way/1368065127','way/1409419179']);
export const mappedAreas = areas => areas.filter(a => a.src==='osm' && MAPPED_AREA_IDS.includes(a.id));
const AREA_LINE = '#7d7d7d';
const areaText = a => 'OSM '+a.id+' · '+(placeName(a)??'Name not published in map')+' · '+a.kind+'. Mapped area outline from the source, not a surveyed boundary and not a statement of current use or access.';
export function viewTileKeys(keys, view) {
  if (!(view.scale>=DETAIL_LIMITS.minScale && view.width>0 && view.height>0)) return null;
  const b=box(view),s=WORLD.tileSize, found=[];
  // One neighboring tile catches source polygons crossing assignment boundaries; actual ring bbox culling follows.
  for(let i=Math.floor(b.minX/s)-1;i<=Math.floor(b.maxX/s)+1;i++)for(let j=Math.floor(b.minZ/s)-1;j<=Math.floor(b.maxZ/s)+1;j++){
    const k=i+'_'+j;if(keys.has(k))found.push(k);
    if(found.length>DETAIL_LIMITS.tiles)return null;
  }
  return found.sort();
}
export class MapDetails {
  constructor({keys,readTile,status=()=>{},inspect=()=>{},areas=[]}){
    this.keys=new Set(keys);this.readTile=readTile;this.status=status;this.inspect=inspect;
    this.enabled=false;this.active=false;this.cache=new Map();this.inFlight=new Map();this.failed=new Set();
    this.wanted=[];this.signature=null;this.message='';this.visible={buildings:[],points:[]};this.redraw=()=>{};
    this.areas=areas.map(a=>({a,box:bounds(a.rings.flat())}));this.visibleAreas=[];
  }
  setEnabled(value){this.enabled=Boolean(value);this.failed.clear();this.signature=null;this.wanted=[];this.visible={buildings:[],points:[]};this.visibleAreas=[];this.inspect('');}
  setActive(value){this.active=Boolean(value);if(!this.active){this.wanted=[];this.signature=null;this.redraw=()=>{};this.visible={buildings:[],points:[]};this.visibleAreas=[];this.inspect('');}}
  note(message){if(message!==this.message){this.message=message;this.status(message)}}
  trim(){while(this.cache.size>DETAIL_LIMITS.cache){const key=[...this.cache.keys()].find(k=>!this.wanted.includes(k));if(!key)break;this.cache.delete(key)}}
  pump(){
    if(!this.enabled||!this.active)return;
    for(const key of this.wanted){
      if(this.inFlight.size>=DETAIL_LIMITS.inFlight)break;
      if(this.cache.has(key)||this.inFlight.has(key)||this.failed.has(key))continue;
      const p=Promise.resolve().then(()=>this.readTile(key)).then(tile=>{
        if(tile.key!==key||!Array.isArray(tile.buildings)||!Array.isArray(tile.points))throw new Error('Invalid detail tile');
        if(this.wanted.includes(key)&&this.enabled&&this.active){
          this.cache.delete(key);this.cache.set(key,{buildings:tile.buildings.filter(sourcedBuilding).map(b=>({b,box:bounds(b.rings.flat()),group:groupOf(b)})),points:tile.points.filter(sourcedPoint)});this.trim();
        }
      }).catch(()=>{if(this.wanted.includes(key)&&this.active&&this.enabled)this.failed.add(key)}).finally(()=>{
        this.inFlight.delete(key);this.pump();if(this.active&&this.enabled&&this.wanted.includes(key)&&this.wanted.every(k=>this.cache.has(k)||this.failed.has(k)))this.redraw();
      });
      this.inFlight.set(key,p);
    }
  }
  prepare(view,redraw){
    this.visible={buildings:[],points:[]};this.visibleAreas=[];this.redraw=redraw;
    if(!this.active||!this.enabled){this.wanted=[];this.signature=null;return this.visible}
    const keys=viewTileKeys(this.keys,view);
    if(!keys){this.wanted=[];this.signature=null;this.note('Zoom in further for mapped footprints and source points.');return this.visible}
    const signature=keys.join('|');
    if(signature!==this.signature){this.signature=signature;this.wanted=keys;this.failed=new Set([...this.failed].filter(k=>keys.includes(k)));this.trim();}
    this.pump();const missing=keys.filter(k=>!this.cache.has(k));
    if(missing.length){this.note(missing.some(k=>this.failed.has(k))?'Some source map tiles unavailable. Toggle details to retry.':'Loading source map details…');return this.visible}
    const q=box(view),buildings=[],points=[],seenB=new Set(),seenP=new Set();
    for(const k of keys){const t=this.cache.get(k);for(const v of t.buildings)if(overlap(v.box,q)&&!seenB.has(v.b.id)){seenB.add(v.b.id);buildings.push(v)}for(const p of t.points)if(p.x>=q.minX&&p.x<=q.maxX&&p.z>=q.minZ&&p.z<=q.maxZ&&!seenP.has(p.id)){seenP.add(p.id);points.push(p)}}
    if(buildings.length>DETAIL_LIMITS.buildings||points.length>DETAIL_LIMITS.points){this.note('Zoom in for complete source details at this density.');return this.visible}
    this.visible={buildings,points};this.note(buildings.length+' footprints · '+points.length+' mapped points. Tap a feature for source details (also selects directions).');
    // Only with the complete footprints and points of this view, so that those always win an inspection.
    this.visibleAreas=this.areas.filter(v=>overlap(v.box,q));
    return this.visible;
  }
  drawBuildings(c,scale){
    const groups={osm:new Path2D(),aerial:new Path2D(),held:new Path2D()},any={};
    for(const v of this.visible.buildings){const path=groups[v.group];for(const ring of v.b.rings){ring.forEach(([x,z],i)=>i?path.lineTo(x,z):path.moveTo(x,z));path.closePath()}any[v.group]=true}
    c.save();for(const [g,p]of Object.entries(groups)){if(!any[g])continue;c.strokeStyle=C[g];c.lineWidth=(g==='held'?1.5:.8)/scale;if(g==='held'){c.setLineDash([4/scale,3/scale]);c.stroke(p);c.setLineDash([])}else{c.globalAlpha=.45;c.fillStyle=C[g];c.fill(p,'evenodd');c.globalAlpha=1;c.stroke(p)}}c.restore();
  }
  /** Thin neutral outlines of the mapped areas in view, exact source rings, never filled. */
  drawAreas(c,scale){
    if(!this.visibleAreas.length)return;
    const path=new Path2D();
    for(const v of this.visibleAreas)for(const ring of v.a.rings){ring.forEach(([x,z],i)=>i?path.lineTo(x,z):path.moveTo(x,z));path.closePath()}
    c.save();c.strokeStyle=AREA_LINE;c.lineWidth=1/scale;c.stroke(path);c.restore();
  }
  /** The mapped area whose drawn outline is nearest, within the same reach as a point. Being inside one is not a hit: the largest spans the city. */
  areaAt(x,z,scale){
    let best=null;
    for(const v of this.visibleAreas)for(const ring of v.a.rings){const d=closestOnLine(x,z,ring,true).dist;if(d<=7/scale&&d<(best?.d??Infinity))best={d,a:v.a}}
    return best?.a??null;
  }
  drawDots(c,toCanvas){
    c.save();for(const p of this.visible.points){const [x,z]=toCanvas(p.x,p.z);c.beginPath();c.arc(x,z,3,0,2*Math.PI);c.fillStyle=C.poi;c.fill();c.strokeStyle='#fff';c.lineWidth=1;c.stroke()}c.restore();
  }
  drawLabels(c,toCanvas,view,taken){
    if(view.scale<1.2)return;
    c.save();c.font='500 11px system-ui, sans-serif';c.fillStyle=C.poi;c.strokeStyle='rgba(255,252,244,.93)';c.lineWidth=3;let count=0;
    for(const p of this.visible.points){const name=placeName(p);if(!name||count>=DETAIL_LIMITS.labels)continue;const [x,z]=toCanvas(p.x,p.z),w=c.measureText(name).width;
      const slots=[[x+7,z],[x-w-7,z],[x+7,z-13],[x-w-7,z+13]];const slot=slots.find(([a,b])=>a>=4&&a+w<=view.width-4&&b>=8&&b<=view.height-8&&!taken.some(t=>a<t[2]&&a+w>t[0]&&b-7<t[3]&&b+7>t[1]));if(!slot)continue;taken.push([slot[0],slot[1]-7,slot[0]+w,slot[1]+7]);c.strokeText(name,...slot);c.fillText(name,...slot);count++}
    c.restore();
  }
  describeAt(x,z,scale){
    if(!this.enabled||!this.active)return;
    const point=this.visible.points.map(p=>({p,d:Math.hypot(p.x-x,p.z-z)})).filter(q=>q.d<=7/scale).sort((a,b)=>a.d-b.d)[0];
    if(point){const p=point.p;this.inspect('OSM '+p.id+' · '+(placeName(p)??'Name not published in map')+' · '+p.kind+'. Source location, not a surveyed building entrance.');return}
    const v=this.visible.buildings.find(v=>pointInPolygon(x,z,v.b.rings));
    if(!v){const area=this.areaAt(x,z,scale);if(area){this.inspect(areaText(area));return}this.inspect('No source feature selected.');return}
    const b=v.b,source=b.src==='osm'?'OpenStreetMap':b.src==='overture:osm'?'Overture (OSM)':b.src==='overture:microsoft'?'Overture (Microsoft building inference)':'Overture (Google Open Buildings inference)';
    const use=b.use==null?'Use not recorded':'Use '+b.use+(b.useSrc&&b.useSrc!=='osm'?' from '+b.useSrc:'');
    const tags=mapTags(b),height=tags?[b.height==null?'Height not recorded':null,'Map tags, not a survey: '+tags.values.join(', '),tags.conflict,tags.drawn,tags.colours?'colour shades as drawn are modelled':null,tags.roofColour?'a tagged roof colour may not show':null].filter(Boolean).join(' · '):b.height==null?'Height not recorded':'Mapped height '+b.height+' m';
    this.inspect(source+' · '+b.id+' · '+(placeName(b)??'Name not published in map')+' · '+use+' · '+height+(!tags&&b.levels!=null?' · '+b.levels+' levels recorded':'')+(v.group==='held'?' · Uncertain roofprint, volume held from scene.':' · Footprint source, not surveyed façade.'));
  }
}
