// Modelled destination choices, not an assertion about actual pilgrims or residents.
// Keep a role and a reachable route through the real modeled pedestrian graph, rather than new dice at each junction.
import { KIND } from './places.js';
const CELL=80;
const key=(x,z)=>Math.floor(x/CELL)+','+Math.floor(z/CELL);
const localKind=k=>k===KIND.TEMPLE?'temple-approach':k===KIND.COURT?'outer-court':k===KIND.GATE?'gate-side-view':k===KIND.MARKET||k===KIND.GRAND?'market-street':k===KIND.STATION?'station-walk':k===KIND.BEACH||k===KIND.CALM_BEACH?'shore-walk':'local-street';
export class PurposePlanner {
  constructor(nav,places,gateFlow) {
    Object.assign(this,{nav,places,gateFlow});
    this.cells=new Map();
    for(const p of places.pieces) {
      const e=nav.edges[p.edge];
      if(!e||e.kind==='steps'||gateFlow.edges.has(p.edge)||!gateFlow.standAllowed(p.x,p.z,0.5))continue;
      const k=key(p.x,p.z);
      if(!this.cells.has(k))this.cells.set(k,[]);
      this.cells.get(k).push(p);
    }
  }
  start(g) {
    const e=this.nav.edges[g.edge], along=Math.max(0,Math.min(e.length,g.dir>0?g.s:e.length-g.s));
    const q=this.nav.pointOnEdge(g.edge,along);
    return {edge:g.edge,along,x:q.x,z:q.z,dist:0,component:e.component};
  }
  route(g,target,kind) {
    const start=this.start(g), nav=this.nav;
    const allowGate=kind==='outer-court'||kind==='court-exit';
    const closed=(e,k)=>this.places.shut[k]===1 || (!allowGate&&this.gateFlow.edges.has(k)&&k!==g.edge);
    return nav.route(start,{edge:target.edge,along:target.along,x:target.x,z:target.z,dist:0,component:nav.edges[target.edge].component},{closed,maxSnap:8});
  }
  // The court visitor leaves via the shortest reachable ordinary graph path to a safe exterior piece.
  // Gate position and direction come from mapped public access, not random destination attraction.
  pickExit(g,role) {
    const nav=this.nav, start=this.start(g), visitedExit=g.visit?.crossedGate;
    let best=null;
    for(const gate of this.gateFlow.gates) {
      if(visitedExit && gate.id!==visitedExit)continue;
      const e=nav.edges[gate.edge], outer=Math.hypot(nav.nodes[e.a][0]-gate.mouth[0],nav.nodes[e.a][1]-gate.mouth[1]) < Math.hypot(nav.nodes[e.b][0]-gate.mouth[0],nav.nodes[e.b][1]-gate.mouth[1]) ? e.a:e.b;
      const forward=outer===e.b;
      const cx=Math.floor(gate.mouth[0]/CELL),cz=Math.floor(gate.mouth[1]/CELL),near=[];
      for(let dz=-1;dz<=1;dz++)for(let dx=-1;dx<=1;dx++)for(const p of this.cells.get((cx+dx)+','+(cz+dz))??[]) {
        if(this.places.shut[p.edge]||this.places.court[p.edge]||nav.edges[p.edge].component!==start.component)continue;
        const x=p.x-gate.mouth[0],z=p.z-gate.mouth[1],d=Math.hypot(x,z);
        if(d<5||d>24||x*gate.dx+z*gate.dz>-4)continue;
        near.push([p,d]);
      }
      near.sort((a,b)=>a[1]-b[1]||a[0].index-b[0].index);
      for(const [p] of near.slice(0,10)) {
        const along=(p.from+p.to)/2,q=nav.pointOnEdge(p.edge,along),target={edge:p.edge,along,x:q.x,z:q.z,index:p.index};
        const route=this.route(g,target,'court-exit');
        if(!route||!route.edges.length||route.edges[0].edge!==g.edge)continue;
        const firstGate=route.edges.find(r=>this.gateFlow.edges.has(r.edge));
        if(!visitedExit && (!firstGate||firstGate.edge!==gate.edge||firstGate.forward!==forward))continue;
        if(!best||route.length<best.route.length-1e-6)best={kind:'court-exit',role,target,route,initialLength:route.length,attempts:0,exitGate:gate.id};
      }
    }
    return best;
  }
  pick(g,role,previous=null,phase=null) {
    if(phase==='exit')return this.pickExit(g,role);
    const start=this.start(g),r=g.rng,nav=this.nav,places=this.places;
    const label=phase==='exit'?'court-exit':localKind(role);
    const courtVisit=label==='outer-court'||label==='court-exit';
    const cx=Math.floor(start.x/CELL),cz=Math.floor(start.z/CELL);
    let choices=[];
    for(let iz=cz-2;iz<=cz+2;iz++)for(let ix=cx-2;ix<=cx+2;ix++){
      for(const p of this.cells.get(ix+','+iz)??[]) {
        const dist=Math.hypot(p.x-start.x,p.z-start.z);
        if(dist<(courtVisit?12:22)||dist>(courtVisit?95:160)||p.edge===g.edge||places.shut[p.edge]||nav.edges[p.edge].component!==start.component||p.index===previous?.index)continue;
        const court=places.court[p.edge]===1;
        if(label==='outer-court'&&!court||label==='court-exit'&&court||label!=='outer-court'&&label!=='court-exit'&&court)continue;
        let weight=(p.kind===role?2.6:0.6)/(35+dist);
        if(courtVisit)weight/=(15+dist);
        if(role===KIND.TEMPLE&&label!=='court-exit') {const gate=this.gateFlow.gates.find(q=>q.id==='lion-gate');if(gate)weight*=1+2*Math.max(0,1-Math.hypot(p.x-gate.mouth[0],p.z-gate.mouth[1])/110);}
        choices.push([p,weight]);
      }
    }
    // Try a bounded number of actual routes; do not compute a field per NPC or retry endlessly.
    const tries=Math.min(choices.length,12);
    for(let i=0;i<tries&&choices.length;i++){
      const p=r.weighted(choices),j=choices.findIndex(x=>x[0]===p);choices.splice(j,1);
      const along=(p.from+p.to)/2, q=nav.pointOnEdge(p.edge,along),target={edge:p.edge,along,x:q.x,z:q.z,index:p.index};
      const route=this.route(g,target,label);
      if(!route||route.length<(courtVisit?12:15)||route.length>(courtVisit?180:320)||!route.edges.length)continue;
      const first=route.edges[0];
      if(first.edge!==g.edge|| (first.forward!==(g.dir>0)&&label!=='court-exit'))continue;
      return {kind:label,role,target,route,initialLength:route.length,attempts:0};
    }
    return null;
  }
  replan(g,purpose) {
    if(purpose.attempts>=3)return false;
    purpose.attempts++;
    const route=this.route(g,purpose.target,purpose.kind);
    if(!route||!route.edges.length||route.edges[0].edge!==g.edge||route.edges[0].forward!==(g.dir>0))return false;
    purpose.route=route;return true;
  }
  next(g) {
    const a=g.purpose?.route?.edges;
    if(!a)return null;
    const at=a.findIndex((e,i)=>i>=(g.purpose.cursor??0)&&e.edge===g.edge&&e.forward===(g.dir>0));
    if(at<0)return null;
    g.purpose.cursor=at;
    const next=a[at+1];
    return next?{edge:next.edge,dir:next.forward?1:-1}:null;
  }
  arrived(g,x,z) {
    const p=g.purpose;
    if(!p||g.edge!==p.target.edge)return false;
    const along=g.dir>0?g.s:this.nav.edges[g.edge].length-g.s;
    // Reaching the actual point on the selected edge, with room for the ordinary sideways walking lane.
    return Math.abs(along-p.target.along)<=2.0&&Math.hypot(x-p.target.x,z-p.target.z)<=5.5;
  }
}
