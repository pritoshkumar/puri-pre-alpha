// One pre-existing MODELLED generic lane pump, no mapped water identity or new placement.
import{hash32}from'../shared/rng.js';
const site=Object.freeze({"proto":"street_hand_pump","x":538.1981313757044,"y":0,"z":-167.91652950195507,"yaw":2.686479017014027,"scale":1,"src":"modelled"});
export function pumpCanaryInstances(tile,roads,around,items,enabled,available){
 if(!enabled||!available||tile.key!=='2_-1'||!around)return items;
 if(hash32('pump tile',JSON.stringify(tile))!==290294665||hash32('pump roads',JSON.stringify(roads))!==1362896984||hash32('pump around',JSON.stringify([...around].sort((a,b)=>a[0].localeCompare(b[0]))))!==1438036744)return items;
 const matches=items.filter(x=>JSON.stringify(x)===JSON.stringify(site));if(matches.length!==1)return items;
 return items.map(i=>i===matches[0]?{...i,proto:'street_hand_pump_canary'}:i);
}
