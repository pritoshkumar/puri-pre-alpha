// Protected pedestrian through-paths at the four *modelled* outer gate openings, not real access claims.
// Keeps waiting/standing bodies beside the route. Moving pedestrians retain native collision and ordinary input.
import { courtPlan } from '../landmarks/court_plan.js';
import { pillarFrame, PILLAR_BASE } from '../landmarks/pillar.js';
const OUT=5, IN=4, HALF=0.60, MARGIN=0.07;
const ids=new Set(['lion-gate','north-gate','south-gate','west-gate']);
const distance=(a,b,x,z)=>{const dx=b[0]-a[0],dz=b[1]-a[1],den=dx*dx+dz*dz,t=den>1e-9?Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/den)):0;return Math.hypot(x-a[0]-t*dx,z-a[1]-t*dz);};
export class GateFlow {
  constructor(landmarks,nav) {
    this.gates=[];
    for(const l of landmarks) {
      if(!ids.has(l.id)||!l.passage||l.passage.width<2.4)continue;
      const [a,b]=[l.passage.line[0],l.passage.line.at(-1)],n=Math.hypot(b[0]-a[0],b[1]-a[1]);
      if(n<1)continue;
      const dx=(b[0]-a[0])/n,dz=(b[1]-a[1])/n;
      const near=nav.nearest((a[0]+b[0])/2,(a[1]+b[1])/2,{maxDist:1,accept:e=>e.kind==='access'});
      if(!near)continue;
      const e=nav.edges[near.edge];
      if(!e?.id||!l.osm?.some(id=>e.id==='access/'+id))continue;
      this.gates.push({id:l.id,edge:near.edge,a:[a[0]-OUT*dx,a[1]-OUT*dz],b:[b[0]+IN*dx,b[1]+IN*dz],mouth:a,inside:b,dx,dz,width:l.passage.width});
    }
    this.edges=new Set(this.gates.map(g=>g.edge));
    // Extend the reserved through-path along the same derived flight geometry the collision builder uses.
    // Stop on the modeled outer landing, before the closed inner wall; never add an interior access edge.
    const find=id=>landmarks.find(l=>l.id===id);
    const court=find('jagannath-precinct')?courtPlan(find):null;
    for(const g of this.gates){
      const p=court?.gates.find(x=>x.id===g.id);
      g.path=[g.a,g.mouth,g.inside,g.b];
      g.approaches=[];
      if(p){
        const foot=p.lane.out([0,p.flight.foot]),top=p.lane.out([0,p.flight.top]);
        const landing=p.lane.out([0,Math.max(p.wall+1.5,p.flight.top-2.0)]);
        g.path=[g.a,g.mouth,g.inside,foot,top,landing];
        g.flight={foot,top,landing,wall:p.lane.out([0,p.wall]),innerGate:[p.innerGate.x,p.innerGate.z],treads:p.flight.treads.length};
      }
      // The actual model places Aruna's stepped plinth on the Lion Gate axis.
      // Reserve two narrow, mapped forecourt approaches on its sides, not inside
      // its solid body. Obtain every vertex from the existing pillar frame.
      if(g.id==='lion-gate' && find('aruna-pillar')) {
        const pillar=pillarFrame(find), clearance=PILLAR_BASE+2.25;
        for(const side of [-1,1]) {
          const path=[pillar.out([side*(clearance+0.5),8]),pillar.out([side*clearance,-3.4]),g.mouth];
          const linked=path.every(q=>nav.nearest(q[0],q[1],{maxDist:5,accept:e=>e.kind==='area'||e.kind==='access'}));
          if(linked)g.approaches.push(path);
        }
      }
    }
  }
  contains(x,z,r=0) {return this.gates.some(g=>[g.path,...g.approaches].some(path=>path.slice(1).some((b,i)=>distance(path[i],b,x,z)<HALF+r+MARGIN)));}
  standAllowed(x,z,r=0.22) {return !this.contains(x,z,r);}
  // The center through-path remains the original independent corridor. The
  // physical opening itself is no-idle: a stationary body can choke two streams
  // even when the center strip is clear. This check changes no traversability,
  // graph, queue or colliders.
  passageStandAllowed(x,z,r=0.22) {
    return !this.gates.some(g=>{
      const dx=x-g.mouth[0],dz=z-g.mouth[1],along=dx*g.dx+dz*g.dz;
      const length=Math.hypot(g.inside[0]-g.mouth[0],g.inside[1]-g.mouth[1]);
      const lateral=Math.abs(dx*g.dz-dz*g.dx);
      return along+r>0&&along-r<length&&lateral<g.width/2+r;
    });
  }
  // A direct queue approach must not cross the reserved route: a group already in it continues until safely beside it.
  approachAllowed(x,z,tx,tz,r=0.22) {
    const n=Math.max(1,Math.ceil(Math.hypot(tx-x,tz-z)/0.25));
    for(let i=0;i<=n;i++)if(this.contains(x+(tx-x)*i/n,z+(tz-z)*i/n,r))return false;
    return true;
  }
  edgeTouches(edge) {
    if(!edge?.line)return false;
    for(let k=1;k<edge.line.length;k++) {
      const a=edge.line[k-1],b=edge.line[k],n=Math.max(1,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/0.5));
      for(let i=0;i<=n;i++)if(this.contains(a[0]+(b[0]-a[0])*i/n,a[1]+(b[1]-a[1])*i/n))return true;
    }
    return false;
  }
  gateAt(x,z,extra=0) {return this.gates.find(g=>distance(g.a,g.b,x,z)<g.width/2+extra)||null;}
  // Side-space candidate with child kept on their adult's left. Native collision still decides whether it is reachable.
  passingPlace(x,z,player,r,child=false) {
    const main=this.gateAt(x,z,0.55);
    let g=main&&this.gateAt(player.x,player.z,1.5)?main:null;
    // For the outside paths, choose a local approach segment, not the inner
    // gate axis. Both people must be near that same segment. This keeps
    // refuge candidates local; #roomAt/#manned still veto collisions.
    if(!g) {
      let best=Infinity;
      for(const gate of this.gates)for(const path of gate.approaches)for(let i=1;i<path.length;i++) {
        const a=path[i-1],b=path[i],d=distance(a,b,x,z);
        if(d>2.05||distance(a,b,player.x,player.z)>3||d>=best)continue;
        const len=Math.hypot(b[0]-a[0],b[1]-a[1]);if(len<0.01)continue;
        g={mouth:a,dx:(b[0]-a[0])/len,dz:(b[1]-a[1])/len,width:gate.width};best=d;
      }
    }
    if(!g)return null;
    const want=Math.hypot(player.wantX,player.wantZ);
    if(want<0.1)return null;
    const px=x-player.x,pz=z-player.z,forward=(px*player.wantX+pz*player.wantZ)/want;
    if(forward<0||forward>2.1||Math.abs(px*player.wantZ-pz*player.wantX)/want>0.78)return null;
    const sideSign=((x-g.mouth[0])*g.dz-(z-g.mouth[1])*g.dx)>=0?1:-1;
    const along=(x-g.mouth[0])*g.dx+(z-g.mouth[1])*g.dz;
    const off=Math.min(g.width/2-r-0.1,child?0.67:1.06);
    const side=sideSign*off;
    return {x:g.mouth[0]+g.dx*along+g.dz*side,z:g.mouth[1]+g.dz*along-g.dx*side};
  }
}
