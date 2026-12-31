/* Independent native CPU room collision: exact pinned P69-R2 boxes and boundaries.
   Same conservative swept player motion as Nata, without sharing Nata globals. */
export function createJagamohanaPhysics(c) {
  function free(x,z,r=c.playerRadius) {
    if(!Number.isFinite(x)||!Number.isFinite(z)||!Number.isFinite(r)||r<0)return false;
    if(Math.abs(x)>c.innerHalf-r||Math.abs(z)>c.innerHalf-r)return false;
    return c.boxes.every(([a,b,q,d])=>{
      const px=Math.max(a,Math.min(q,x)),pz=Math.max(b,Math.min(d,z));
      return Math.hypot(x-px,z-pz)+1e-10>=r;
    });
  }
  function move(state,x,z,dt,run=false) {
    if(!free(state.x,state.z)||!Number.isFinite(dt)||dt<0||!Number.isFinite(x)||!Number.isFinite(z))return {...state};
    const len=Math.hypot(x,z);if(!len||!dt)return {...state};
    const length=Math.min(dt,.1)*(run?c.runSpeed:c.walkSpeed)*Math.min(len,1);
    const count=Math.max(1,Math.ceil(length/.025)),dx=x/len*length/count,dz=z/len*length/count;
    let a=state.x,b=state.z;
    for(let i=0;i<count;i++){
      if(free(a+dx,b+dz,c.playerRadius+.025)){a+=dx;b+=dz;}
      else{if(free(a+dx,b,c.playerRadius+.025))a+=dx;if(free(a,b+dz,c.playerRadius+.025))b+=dz;}
    }
    return {x:a,z:b};
  }
  return {free,move};
}
