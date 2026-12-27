
import { hash32 } from '../shared/rng.js';
const K='8_3', ID='way/1364539652';
const hash=(key,value)=>hash32('pool source '+key,JSON.stringify(value));
const OLD_SURFACES=[{"kind":"earth","mat":"earth","matSrc":"modelled","rings":[[[1649.94,750],[1650,749.85],[1650.56,748.38],[1654.84,748.62],[1656.8,744.74],[1660.22,745.59],[1663.52,739.02],[1660.96,737.44],[1664.38,730.39],[1654.1,726.13],[1650.56,733.06],[1652.03,735.01],[1651.05,738.17],[1650,737.79],[1650,704],[1651.86,700],[1657.86,700],[1657.9,700.26],[1659.74,700],[1664.24,700],[1662.91,703.42],[1666.29,708.3],[1664.17,712.5],[1659.39,711.52],[1656.03,719.76],[1668.25,723.96],[1678.22,704.81],[1674.16,701.46],[1674.6,700],[1692.7,700],[1700,721.08],[1700,750],[1676.6,750],[1675.63,746.06],[1669.57,747.56],[1670.17,750],[1650,750]],[[1682.92,722.27],[1683.26,726.11],[1689.7,725.54],[1689.34,721.68]]],"src":"modelled","seg":null,"angle":0},{"kind":"earth","mat":"earth","matSrc":"modelled","rings":[[[1650,750],[1670.17,750],[1671.58,755.7],[1677.64,754.21],[1676.6,750],[1700,750],[1700,782.96],[1651.68,800],[1650,800]]],"src":"modelled","seg":null,"angle":0}];
const BEFORE=1649509773, AFTER=1040968424;
const COUNTS={runs:196,posts:46,gates:23,far:114,plants:330,things:87,colliders:869};
const HASHES={runs:2781139304,posts:2938334776,gates:1800872779,far:487965328,plants:94435870,things:3853683908,colliders:2003233732};
const IDS=Object.freeze(['overture/a4546bbc-67e2-4668-87d9-7f138c299db6|vacant/170088364/0/2','relation/18782077#2|vacant/170088364/0/2']);
const PLANTS=[49,50,175,176,180], THINGS=[65], SOLIDS=[200,219,220,667,668,816];
const active=t=>t?.key===K&&t.surfaces?.at(-1)?.pool===true&&t.surfaces.at(-1).sourceArea===ID;
function reservationTile(tile){
  if(!active(tile))return tile;
  if(hash('tile',tile)!==AFTER)throw new Error('Pool exact source tile mismatch');
  const view={...tile,surfaces:tile.surfaces.slice(0,-1)};
  view.surfaces[14]=OLD_SURFACES[0];view.surfaces[15]=OLD_SURFACES[1];
  if(hash('tile',view)!==BEFORE)throw new Error('Pool exact reservation tile mismatch');
  return view;
}
// Keep original source-based procedural reservation/RNG and complete original plan.
// Only final physical+visual emissions are held; it does not imply any actual owner or access.
export function poolReservationInput(tile,world){
  const candidate=world.around?.get(K); if(!active(tile)&&!active(candidate))return {tile,world};
  const t=reservationTile(tile),around=new Map(world.around??[]);
  if(active(candidate))around.set(K,reservationTile(candidate));if(active(tile))around.set(K,t);
  return{tile:t,world:{...world,around}};
}
export function poolHeldOwners(tile,plan){
  if(!active(tile))return null;
  if(hash('tile',tile)!==AFTER||plan.key!==K||Object.keys(HASHES).some(k=>hash(k,plan[k])!==HASHES[k])||Object.keys(COUNTS).some(k=>plan[k].length!==COUNTS[k]))throw new Error('Pool exact owner plan mismatch');
  const runs=plan.runs.filter(r=>IDS.includes(r.id));
  if(runs.length!==2||plan.runs[94]!==runs[0]||plan.runs[106]!==runs[1]||plan.posts.some(p=>IDS.includes(p.id))||plan.gates.some(g=>IDS.includes(g.id))||plan.far.some(g=>IDS.includes(g.id)))throw new Error('Pool owner scope mismatch');
  const plants=new Set(PLANTS.map(i=>plan.plants[i])),things=new Set(THINGS.map(i=>plan.things[i])),colliderIndices=new Set(SOLIDS);
  if(plan.plants[49].kind!=='drumstick'||plan.plants[50].kind!=='coconut'||plan.things[65].name!=='shed_2'||SOLIDS.map(i=>plan.colliders[i].tag).join(',')!=='plot:leaf,plot:wall,plot:wall,plot:tree,plot:tree,plot:shed')throw new Error('Pool owner object mismatch');
  return {ids:IDS,runs,posts:[],gates:[],plants,things,colliderIndices};
}
