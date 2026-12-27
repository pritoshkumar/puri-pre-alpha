// Three exact existing modeled signs. Names fictional, no correspondence to mapped merchant POI.
import { setLine } from './raster.js';
export const NAMED_THREE_PILOTS = Object.freeze([
  Object.freeze({key:'pilot:sweets_suna_kirana',src:'modelled',trade:'sweets',old:'Fresh sweets',en:'Suna Kirana Sweet Shop',or:'ସୁନା କିରଣ  ମିଠା ଦୋକାନ',x:413.7302865644526,y:3.5006647996496767,z:-235.94125270084155,yaw:-2.3297403534411676,w:2.5209192498352344,h:.6663169658900014,swatch:5,rect:[2794,3180,540,100]}),
  Object.freeze({key:'pilot:eatery_nila_taranga',src:'modelled',trade:'meals',old:'Pure veg meals',en:'Nila Taranga Veg Eatery',or:'ନୀଳ ତରଙ୍ଗ  ନିରାମିଷ ଭୋଜନ',x:410.22090929015894,y:3.5006647996496767,z:-232.30559514938497,yaw:-2.3297403534411676,w:2.5430357230010436,h:.6663169658900014,swatch:11,rect:[1965,3267,540,100]}),
  Object.freeze({key:'pilot:pharmacy_aloka',src:'modelled',trade:'medicine',old:'Chemist',en:'Aloka Medicine Shop',or:'ଆଲୋକ  ଔଷଧ ଦୋକାନ',x:844.7793814465148,y:3.5318798455076754,z:630.9620893492931,yaw:1.413531183437119,w:2.2224933461628096,h:.8183618684937239,swatch:3,rect:[3138,657,500,130]}),
]);
// Exact source, old wording, trade, world center, yaw and physical dimensions guard.
// Use the inspected existing board placement; no new geometry or merchant identity.
export function findNamedThree(pen,b,src) {
  const f=pen.f;
  if(b.shows!=='words')return null;
  const cx=(b.x0+b.x1)/2,cy=(b.y0+b.y1)/2,z=b.z+b.d;
  const here=[f.ox+f.ux*cx+f.nx*z,cy,f.oz+f.uz*cx+f.nz*z,Math.atan2(f.nx,f.nz),b.x1-b.x0,b.y1-b.y0];
  return NAMED_THREE_PILOTS.find(p=>src===p.src&&b.trade===p.trade&&b.say===p.old&&here.every((v,i)=>Math.abs(v-[p.x,p.y,p.z,p.yaw,p.w,p.h][i])<.00001))??null;
}
function faceOf(p,shaper){
  const [,,rw,rh]=p.rect,density=225,width=rw/density,height=rh/density;
  const ink=[],heights=[];
  for(const [text,frac,cy] of [[p.or,.53,.31],[p.en.toUpperCase(),.31,.78]]){
    if(shaper.missing(text).length)throw Error('missing named sign glyphs: '+p.key);
    const r=setLine(shaper,text,1,{tolerance:.001});
    const s=Math.min(width*.91/(r.ink[2]-r.ink[0]),height*frac/(r.ink[3]-r.ink[1]));
    const x=width/2-s*(r.ink[2]+r.ink[0])/2,y=height*cy+s*(r.ink[3]+r.ink[1])/2;
    const rings=r.rings.map(q=>q.map(([px,py])=>[x+px*s,y-py*s]));
    if(rings.flat().some(([x,y])=>x<0||x>width||y<0||y>height))throw Error('named sign clipping: '+p.key);
    ink.push(...rings);heights.push((r.ink[3]-r.ink[1])*s);
  }
  return {width,height,ink,second:[],holes:[],coded:true,src:'modelled',text:{en:p.en,or:p.or},main:heights[0],density,inkHeights:heights,nameIdentity:'fictional_modelled'};
}
export function addNamedThreeFaces(plan,shaper){
  if(plan.width!==3648||plan.height!==4040||Object.keys(plan.faces).length!==222||!plan.faces['pilot:book_new_page'])throw Error('named three atlas baseline drift');
  for(const p of NAMED_THREE_PILOTS){
    const face=faceOf(p,shaper),[x,y,w,h]=p.rect,g=8;
    if(x-g<0||y-g<24||x+w+g>plan.width||y+h+g>plan.height)throw Error('named sign out of atlas bounds: '+p.key);
    for(const f of Object.values(plan.faces)){
      const [fx,fy,fw,fh]=f.pixels,k=f.coded?8:16;
      if(x-g<fx+fw+k&&x+w+g>fx-k&&y-g<fy+fh+k&&y+h+g>fy-k)throw Error('named sign atlas overlaps '+f.key);
    }
    plan.faces[p.key]={...face,key:p.key,pixels:[x,y,w,h],uv:[x/plan.width,y/plan.height,(x+w)/plan.width,(y+h)/plan.height]};
  }
  return plan;
}
