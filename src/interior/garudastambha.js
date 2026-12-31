/* Original illustrative Garudastambha study. No present-day likeness, ritual,
   measured pedestal/profile, material identification, or real doorway claim.
   See the private source receipt for historical evidence and conflicts. */
import './scene.js';

export const baseHall = globalThis.HALL;
const X = 8.8, Z = 0, baseY = 0.32, shaftLength = 2.1336;
const shaftTop = baseY + shaftLength, capTop = shaftTop + 0.145;
const overall = 3.048, foot = 0.45;
const TAU = 2 * Math.PI;
const dark = [0.235,0.218,0.192];
const shaftStone = [0.255,0.235,0.203];
const figureStone = [0.275,0.249,0.216];
const shape = {position:[],normal:[],color:[],components:[]};

const sub = (a,b) => a.map((x,i)=>x-b[i]);
const add = (a,b) => a.map((x,i)=>x+b[i]);
const mul = (a,k) => a.map(x=>x*k);
const dot = (a,b) => a.reduce((q,x,i)=>q+x*b[i],0);
const cross = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const unit = (a) => {const v=Math.hypot(...a);if(!(v>0))throw Error('Degenerate study primitive');return mul(a,1/v)};
function triangle(a,b,c,color){
  const n=unit(cross(sub(b,a),sub(c,a)));
  for(const p of [a,b,c]){
    shape.position.push(X+p[0],p[1],Z+p[2]);
    shape.normal.push(...n);
    shape.color.push(...color);
  }
}
function shell(name,color,rings,bottom,top){
  const start=shape.position.length/9;
  const N=rings[0].length;
  for(const ring of rings)if(ring.length!==N)throw Error('Mismatched profile');
  for(let k=0;k<rings.length-1;k++)for(let j=0;j<N;j++){
    const next=(j+1)%N,a=rings[k][j],b=rings[k+1][j],c=rings[k+1][next],d=rings[k][next];
    triangle(a,b,c,color);triangle(a,c,d,color);
  }
  for(let j=0;j<N;j++){
    const next=(j+1)%N;
    triangle(bottom,rings[0][j],rings[0][next],color);
    triangle(top,rings.at(-1)[next],rings.at(-1)[j],color);
  }
  shape.components.push(Object.freeze({name,fromTri:start,toTri:shape.position.length/9}));
}
function lathe(name,profile,color,n=32,organic=false){
  const rings=profile.map(([y,rad],k)=>Array.from({length:n},(_,j)=>{
    const theta=j*TAU/n,t=(y-baseY)/shaftLength;
    // Restrained asymmetric worn/trunk-like contour; not a measured material or texture.
    const variation=organic?0.0034*Math.sin(3*theta+1.5*t)+0.0018*Math.sin(7*theta-0.7*t)+0.0012*Math.sin(13*theta+2*t):0;
    const x=(rad+variation)*Math.cos(theta),z=(rad+variation)*Math.sin(theta);
    return [x,y,z];
  }));
  shell(name,color,rings,[0,profile[0][0],0],[0,profile.at(-1)[0],0]);
}
function ellipsoid(name,center,radii,color=figureStone,axis=[0,1,0],N=16,M=9){
  const y=unit(axis),ref=Math.abs(dot(y,[0,0,1]))<0.9?[0,0,1]:[1,0,0];
  const x=unit(cross(y,ref)),z=unit(cross(x,y));
  const [rx,ry,rz]=radii;
  const rings=[];
  for(let i=1;i<M;i++){
    const a=-Math.PI/2+i*Math.PI/M,cs=Math.cos(a),ss=Math.sin(a);
    rings.push(Array.from({length:N},(_,j)=>{
      const t=j*TAU/N;
      return add(center,add(mul(y,ry*ss),add(mul(x,rx*cs*Math.cos(t)),mul(z,rz*cs*Math.sin(t)))));
    }));
  }
  shell(name,color,rings,add(center,mul(y,-ry)),add(center,mul(y,ry)));
}
function limb(name,a,b,rad,color=figureStone){
  const d=sub(b,a),center=mul(add(a,b),0.5),len=Math.hypot(...d);
  ellipsoid(name,center,[rad,len/2+rad*.46,rad],color,d,14,8);
}

// Base and capital are intentionally modest, simple rounded stone moldings.
// The 2004 and 2022 accounts differ in dimensions/datum; these are study choices.
lathe('pedestal',[[0,.395],[.027,.426],[.08,.426],[.108,.383],[.14,.36],[.218,.36],[.25,.315],[.285,.28],[baseY,.235]],dark);
const profile=Array.from({length:22},(_,i)=>{
  const t=i/21;
  // Slightly narrower worn lower shaft, gentle irregular swell; no bark ornament.
  const rad=.183-.014*Math.exp(-(((t-.16)/.14)**2))-.012*t+.003*Math.sin(t*TAU*1.3);
  return [baseY+t*shaftLength,rad];
});
lathe('monolithic_round_shaft',profile,shaftStone,36,true);
lathe('capital',[[shaftTop,.196],[shaftTop+.024,.223],[shaftTop+.070,.25],[shaftTop+.095,.25],[capTop,.213]],dark);

// Respectful small folded-hands kneeling silhouette, facing west toward the main hall.
// Exact sculpture/face/wing relief, orientation and dress have not been surveyed.
// Joined individual modeled volumes, not scanned/carved from a protected figure.
const oldFoot=2.5536;
const scaleY=(overall-capTop)/(3.048-oldFoot);
const F=(x,y,z)=>[x,capTop+(y-oldFoot)*scaleY,z];
const E=(name,x,y,z,rx,ry,rz,c=figureStone)=>ellipsoid(name,F(x,y,z),[rx,ry*scaleY,rz],c);
const L=(name,a,b,rad,c=figureStone)=>limb(name,F(...a),F(...b),rad,c);
const clothStone=[.262,.238,.205];
const headStone=[.282,.255,.221];
for(const side of [-1,1]){
  const z=side*.097,tag=side<0?'south':'north';
  E('kneeling_knee_'+tag,-.126,2.605,z,.079,.0514,.060,clothStone);
  L('folded_lower_leg_'+tag,[-.105,2.596,z],[.125,2.586,z],.046,clothStone);
  E('tucked_foot_'+tag,.155,2.583,z,.062,.0294,.047,clothStone);
  L('kneeling_thigh_'+tag,[-.135,2.633,z],[.030,2.702,z],.064,clothStone);
}
E('pelvis',.042,2.682,0,.092,.055,.116,clothStone);
E('upright_torso',.025,2.755,0,.081,.110,.105);
E('neck',.003,2.868,0,.036,.043,.043,headStone);
for(const side of [-1,1]){
  const z=side*.105,tag=side<0?'south':'north';
  // A pair of modest swept back lobes suggests the bird-associated form;
  // no historically asserted feather, wing or relief details.
  L('folded_wing_hint_'+tag,[.082,2.828,z*.67],[.135,2.695,z*1.58],.054,clothStone);
  L('upper_arm_'+tag,[.020,2.826,z],[-.098,2.758,z],.035);
  L('forearm_folded_'+tag,[-.101,2.758,z],[-.168,2.824,side*.020],.029);
  // Two separate palm volumes meet in front of the chest, not held out horizontally.
  E('joined_palm_'+tag,-.174,2.863,side*.014,.029,.048,.017,headStone);
}
E('head',-.004,2.932,0,.063,.075,.062,headStone);
E('bird_face_hint',-.076,2.929,0,.043,.023,.026,headStone);
E('plain_crown_silhouette',.001,3.008,0,.055,.04,.052,headStone);

export const garudaStudy=Object.freeze({
  position:Object.freeze(shape.position),normal:Object.freeze(shape.normal),color:Object.freeze(shape.color),
  components:Object.freeze(shape.components),
  center:Object.freeze([X,Z]),overallHeight:overall,shaftLength,
  obstacle:Object.freeze({name:'ILLUSTRATIVE_Garudastambha',rect:Object.freeze([X-foot,Z-foot,X+foot,Z+foot]),height:overall}),
  note:'Historical east-side Garuda pillar interpretation only; not current surveyed icon, stone type, exact pedestal, or actual access.'
});
if(!baseHall||baseHall.obstacles.some(o=>o.name===garudaStudy.obstacle.name))throw Error('Garudastambha composition base mismatch');
// The native physics module initializes after this one in nata_view.js. It captures the
// composed room, not a changed city world or a modified original obstacle array.
// The conservative square footprint fully contains the round study base.
export const composedHall=Object.freeze({...baseHall,
  position:baseHall.position.concat(garudaStudy.position),
  normal:baseHall.normal.concat(garudaStudy.normal),
  color:baseHall.color.concat(garudaStudy.color),
  obstacles:baseHall.obstacles.concat([garudaStudy.obstacle])
});
globalThis.HALL=composedHall;
