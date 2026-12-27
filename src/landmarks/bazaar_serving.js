// One small, explicitly modelled outer-court earthenware serving display.
// Context only: Odisha Tourism Mahaprasad and NID D'Source Temple Pottery Puri.
// Original dimensions, shapes and placement; no temple ritual, real vendor, food authenticity or access claim.
// Reuses the existing MeshBuilder and goods/wood/cotton materials; no new atlas/textures and no vehicle/character.
import { translation } from '../shared/mesh_builder.js';
import { rect } from './geom.js';

export const SERVING = Object.freeze({shed:3,x:6.5,z:3.525,halfX:1.5,halfZ:.475,top:.65});
export function servingFrame(plan){const a=SERVING;return plan.sheds[a.shed].frame.at(a.x,a.z);}
export function servingRing(plan){return servingFrame(plan).ring(rect(SERVING.halfX,SERVING.halfZ));}
const CLAY=[0xa45b3e,0xba7450,0x966047,0xc48b62,0xaa6346];
const POT_DECK=Object.freeze([
  {x:-1.12,z:-.05,r:.18,h:.23,color:CLAY[0],lid:true},
  {x:-.68,z:.08,r:.21,h:.25,color:CLAY[1],food:'rice'},
  {x:-.20,z:-.06,r:.19,h:.23,color:CLAY[2],lid:true},
  {x:.25,z:.08,r:.20,h:.22,color:CLAY[3],food:'dal'},
  {x:.73,z:-.07,r:.17,h:.19,color:CLAY[4],lid:true},
  {x:1.12,z:.1,r:.14,h:.12,color:CLAY[0],food:'rice'},
]);
function claypot(mb,p,base,lod,clayMaterial) {
  const {x,z,r,h,color,lid,food}=p;
  const n=[14,9,6][lod];
  mb.within(translation(x,base,z),()=>{
    // Hand-shaped lower belly, narrower rim, actual hollow lip and short inner wall.
    const profile=[[0,0],[.54*r,0],[.66*r,.07*h],[.84*r,.19*h],[.97*r,.40*h],[r,.57*h],[.91*r,.75*h],[.78*r,.86*h],[.81*r,.92*h],[.84*r,.97*h],[.82*r,h],[.68*r,h],[.66*r,.94*h],[.70*r,.74*h],[.76*r,.55*h],[.55*r,.19*h],[0,.15*h]];
    const ring=profile.filter((_,i)=>(lod===0?[0,1,3,5,6,8,9,10,11,12,14,16]:lod===1?[0,1,3,5,8,10,11,16]:[0,1,5,8,10,11,16]).includes(i));
    mb.lathe(clayMaterial,ring,n,{color,smooth:lod!==2,ao:.91});
    if(lod===0) {
      // Subtle turning ridge, not painted decoration.
      mb.lathe(clayMaterial,[[.81*r,.912*h],[.85*r,.935*h],[.84*r,.96*h]],n,{color:0xc48b68,ao:.94});
    }
    if(lid){
      const lidProfile=[[0,h+.002],[.70*r,h+.002],[.84*r,h+.006],[.82*r,h+.026],[.49*r,h+.045],[.15*r,h+.057],[.12*r,h+.085],[0,h+.085]];
      mb.lathe(clayMaterial,lod<2?lidProfile:lidProfile.filter((_,i)=>[0,2,4,6,7].includes(i)),n,{color:CLAY[3],smooth:true,ao:.95});
    }else if(food){
      const rice=food==='rice',c=rice?0xe9d7a8:0xb49242;
      mb.lathe('goods',[[0,.85*h],[.59*r,.85*h],[.66*r,.85*h],[.65*r,.87*h],[.39*r,.90*h],[0,.92*h]],n,{color:c,smooth:true,ao:.96});
      if(lod===0) {
        // Very small irregular food texture relief, within bowl. No individual ingredients claimed.
        for(let i=0;i<5;i++){
          const a=i*2.39996,q=(.15+.35*(i%4)/3)*r;
          mb.cylinder('goods',q*Math.cos(a),q*Math.sin(a),.865*h,.91*h+.003,r*.035,r*.028,5,{color:rice?[0xf2e3bd,0xd9c79a][i%2]:[0xc8a751,0xa68c3d][i%2]});
        }
      }
    }
  });
}
export function servingParts(mb,lod,clayMaterial='goods') {
  const {halfX:w,halfZ:d,top:y}=SERVING;
  // Solid low serving table with lower wooden shelf and open front, no new fixed construction or shutter access.
  mb.box('wood',-w,y-.055,-d,w,y,d,{color:0x94704d,ao:.93});
  mb.box('wood',-w+.035,.20,-d+.025,w-.035,.245,d-.025,{color:0x7c5a3c,ao:.84});
  for(const x of [-w+.06,w-.13])for(const z of [-d+.04,d-.11])mb.box('wood',x,0,z,x+.07,y-.055,z+.07,{color:0x805b3a,ao:.86});
  for(const z of [-d+.015,d-.06])mb.box('wood',-w+.055,y-.145,z,w-.055,y-.055,z+.045,{color:0x765337,ao:.84});
  // Narrow clean folded cotton runner behind a few vessels; not a ceremonial decoration.
  mb.box('cotton',-1.43,y+.002,-.39,-.45,y+.013,.36,{color:0xd6cfb6,ao:.96});
  if(lod<2){for(let i=0;i<4;i++)mb.box('cotton',-1.43+i*.012,y+.005,-.40,-1.419+i*.012,y+.019,.37,{color:0xc0b7a0,ao:.9});}
  for(const p of POT_DECK)claypot(mb,p,y+.003,lod,clayMaterial);
  // Five small earthen bowls stacked upright on a lower shelf, and three spare lidded vessels.
  for(const x of [-1.12,-.74,.77]) {
    const r=.13+(x===.77?.04:0);
    for(let i=0;i<(lod===0?3:1);i++) {
      const bottom=.248+i*.028;
      mb.within(translation(x,bottom,-.03),()=>mb.lathe(clayMaterial,[[0,0],[.55*r,0],[.85*r,.024],[r,.046],[.91*r,.064],[.83*r,.058],[.68*r,.025],[0,.018]],[12,8,6][lod],{color:CLAY[(i+2)%CLAY.length],smooth:true,ao:.91}));
    }
  }
  for(const p of [{x:-.33,z:.03,r:.16,h:.18,color:CLAY[0],lid:true},{x:.10,z:-.035,r:.18,h:.21,color:CLAY[2],lid:true},{x:.45,z:.06,r:.13,h:.17,color:CLAY[3],lid:true}])claypot(mb,p,.248,lod,clayMaterial);
}
export function buildServingPilot(work,plan,y) {
  const frame=servingFrame(plan);
  work.mb.within(frame.matrix(y),()=>servingParts(work.mb,work.lod,work.pilot ? 'pilot_bazaar_clay' : 'goods'));
  // Bench gives a visible solid with matching footprint and tabletop height at every LOD; vessels above have actual cylinders.
  work.solid('modelled-serving-table',rect(SERVING.halfX,SERVING.halfZ),y,y+SERVING.top,frame);
  for(const [index,p] of POT_DECK.entries()){
    const [x,z]=frame.out([p.x,p.z]);
    work.post('modelled-serving-vessel-'+index,x,z,p.r,y+SERVING.top,y+SERVING.top+.003+p.h+(p.lid?.085:0));
  }
  work.rests('one outer-court serving display','modelled','Generic earthen vessels and serving table inspired by documented Puri food pottery; no real vendor, sacred offering or observed layout is represented.');
}
