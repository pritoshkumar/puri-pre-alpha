// Optional sole two existing MODELLED yard/vacant trees. No new placement; geometry only after exact verified materials and worker prototype availability.
// Exact source tile/road and whole emitted original instance records guard. Drift, partial group or default mode retains old native tree.
import { hash32 } from '../shared/rng.js';
const wanted = Object.freeze([
 {proto:'plot/coconut_0',x:322.2560029102303,y:-0.02,z:1150.4856854300529,yaw:5.835327404008831,scale:0.8870495539391413,tint:16513765},
 {proto:'plot/coconut_1',x:340.23465604953003,y:-0.02,z:1141.424842002471,yaw:4.764648020269178,scale:0.9406357033876702,tint:14540499}
]);
export function coconutCanaryInstances(tile, roads, instances, enabled, available) {
 if(!enabled||tile.key!=='1_5'||!available)return instances;
 if(hash32('coconut tile',JSON.stringify(tile))!==812185410||hash32('coconut roads',JSON.stringify(roads))!==870165904)return instances;
 const found=wanted.map(target=>instances.filter(x=>JSON.stringify(x)===JSON.stringify(target)));
 if(found.some(x=>x.length!==1))return instances;
 const selected=new Set(found.flat());
 return instances.map(i=>selected.has(i)?{...i,proto:i.proto.replace('/coconut_','/coconut_canary_')}:i);
}
