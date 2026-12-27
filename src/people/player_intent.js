// Anticipation is a conservative second forecast only; actual bodies/velocities remain collision authority.
export function playerIntentConflict(player,x,z,r,playerRadius=0.28){
  if(player.state!=='foot')return false;
  const want=Math.hypot(player.wantX??0,player.wantZ??0);
  if(!(want>0.1)||!Number.isFinite(want))return false;
  const ux=player.wantX/want,uz=player.wantZ/want,dx=x-player.x,dz=z-player.z;
  const along=dx*ux+dz*uz,side=Math.abs(dx*uz-dz*ux),gap=r+playerRadius;
  return along>0 && along<gap+1.2 && side<gap+0.12;
}
export function intendedVelocity(player,x,z,r,playerRadius=0.28){
  if(!playerIntentConflict(player,x,z,r,playerRadius))return null;
  const want=Math.hypot(player.wantX,player.wantZ),ux=player.wantX/want,uz=player.wantZ/want;
  const progress=(player.vx??0)*ux+(player.vz??0)*uz;
  if(progress>=0.6)return null;
  // Slow or stopped player may be obstructed: predict modest intended motion as an additional obstacle,
  // never replace the existing achieved-velocity obstacle.
  return {x:0.65*ux,z:0.65*uz};
}
