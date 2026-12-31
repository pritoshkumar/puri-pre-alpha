/* Standalone walking study. No Puri world or vehicle controls. */
(function(root){
 const H=root.HALL;
 function free(x,z,r=H.playerRadius){
  if(!Number.isFinite(x)||!Number.isFinite(z)||!Number.isFinite(r)||r<0)return false;
  if(Math.abs(x)>H.innerWidth/2-r || Math.abs(z)>H.innerDepth/2-r)return false;
  return H.obstacles.every(o=>{
   const [a,b,c,d]=o.rect;
   const qx=Math.max(a,Math.min(c,x)),qz=Math.max(b,Math.min(d,z));
   return Math.hypot(x-qx,z-qz)+1e-10>=r;
  });
 }
 function move(state,x,z,dt,run=false){
  if(!free(state.x,state.z)||!Number.isFinite(dt)||dt<0||!Number.isFinite(x)||!Number.isFinite(z))return {...state};
  const len=Math.hypot(x,z);if(!len||!dt)return {...state};
  // Same user familiar speed. Conservative substep and expanded pupil footprint; no jump or teleport.
  const length=Math.min(dt,.1)*(run?H.runSpeed:H.walkSpeed)*Math.min(len,1);
  const count=Math.max(1,Math.ceil(length/.025)),dx=x/len*length/count,dz=z/len*length/count;
  let a=state.x,b=state.z;
  // Endpoint-only with 2.5 cm increments plus additional safety inflation r+.025, so entire subsegment stays at least radius.
  for(let i=0;i<count;i++){
   if(free(a+dx,b+dz,H.playerRadius+.025)){a+=dx;b+=dz;}
   else {if(free(a+dx,b,H.playerRadius+.025))a+=dx;if(free(a,b+dz,H.playerRadius+.025))b+=dz;}
  }
  return {x:a,z:b};
 }
 root.HallPhysics={free,move};
 if(typeof module!=='undefined')module.exports=root.HallPhysics;
})(globalThis);
