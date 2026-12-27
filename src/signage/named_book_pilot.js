// Isolated one modelled shop sign, exact coordinates from sealed PieceBuilder label.
// Fictional name only, never a real observed business. Do not add this name to global word deck.
import { setLine } from './raster.js';
export const NAMED_BOOK_PILOT = Object.freeze({ key:'pilot:book_new_page', src:'modelled', trade:'stationery',
  old:'Book store', en:'Nua Prustha Book Shop', or:'ନୂଆ ପୃଷ୍ଠା  ବହି ଦୋକାନ',
  x:713.6794179487055,y:3.4619171279551813,z:617.9698641180246,yaw:-1.8262107898181472,
  w:3.837130211760414,h:.5601774453230903,swatch:10 });
export function matchesNamedBook(pen,b,src){
  const p=NAMED_BOOK_PILOT, f=pen.f;
  if(src!==p.src || b.trade!==p.trade || b.shows!=='words' || b.say!==p.old)return false;
  const cx=(b.x0+b.x1)/2, cy=(b.y0+b.y1)/2,z=b.z+b.d;
  const same=(a,b)=>Math.abs(a-b)<.001;
  return same(f.ox+f.ux*cx+f.nx*z,p.x)&&same(cy,p.y)&&same(f.oz+f.uz*cx+f.nz*z,p.z)
    &&same(Math.atan2(f.nx,f.nz),p.yaw)&&same(b.x1-b.x0,p.w)&&same(b.y1-b.y0,p.h);
}
export function namedBookFace(shaper){
  const {or,en}=NAMED_BOOK_PILOT;
  // The fascia is wide/short, existing address strip retained. Native mask face only; no change to other faces.
  const width=3.7,height=.37;
  const ink=[];
  let heights=[];
  for(const [text,frac,cy] of [[or,.53,.31],[en.toUpperCase(),.31,.78]]){
    if(shaper.missing(text).length)throw Error('missing pilot name glyphs');
    const r=setLine(shaper,text,1,{tolerance:.001});
    const s=Math.min(width*.93/(r.ink[2]-r.ink[0]),height*frac/(r.ink[3]-r.ink[1]));
    const x=width/2-s*(r.ink[2]+r.ink[0])/2,y=height*cy+s*(r.ink[3]+r.ink[1])/2;
    const rings=r.rings.map(q=>q.map(([px,py])=>[x+px*s,y-py*s]));ink.push(...rings);
    heights.push((r.ink[3]-r.ink[1])*s);
  }
  const flat=ink.flat();if(flat.some(([x,y])=>x<0||x>width||y<0||y>height))throw Error('pilot clipping');
  return {width,height,ink,second:[],holes:[],coded:true,src:'modelled',text:{en,or},main:heights[0],density:225,inkHeights:heights,nameIdentity:'fictional_modelled'};
}

// Keep the sealed 3648x4040 atlas dimensions and every old UV exactly unchanged.
// One reviewed free rectangle with safety gutters, fail-closed for any changed baseline.
export function addNamedBookFace(plan,shaper){
  if(plan.width!==3648||plan.height!==4040||Object.keys(plan.faces).length!==221)throw Error('named pilot atlas baseline drift');
  const face=namedBookFace(shaper),x=2796,y=3080,w=Math.ceil(face.width*face.density),h=Math.ceil(face.height*face.density);
  const edge=8; if(x-edge<0||y-edge<24||x+w+edge>plan.width||y+h+edge>plan.height)throw Error('pilot atlas out of bounds');
  for(const f of Object.values(plan.faces)){
    const [fx,fy,fw,fh]=f.pixels,g=f.coded?8:16;
    if(x-edge<fx+fw+g&&x+w+edge>fx-g&&y-edge<fy+fh+g&&y+h+edge>fy-g)throw Error('pilot atlas overlaps '+f.key);
  }
  plan.faces[NAMED_BOOK_PILOT.key]={...face,key:NAMED_BOOK_PILOT.key,pixels:[x,y,w,h],uv:[x/plan.width,y/plan.height,(x+w)/plan.width,(y+h)/plan.height]};
  return plan;
}
