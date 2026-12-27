import{PILOT_MATERIALS,unpackPilot}from'../materials/pilot.js';
import{createVegetationTrialMaterials}from'./banyan_canary_gate.js';
export const PUMP_KEYS=Object.freeze(["pilot_pump_galvanized","pilot_pump_painted","pilot_pump_dark"]);
export async function checkedPumpMaps(read,small,loadMesh=()=>import('../street/pump_canary_mesh.js').then(m=>m.checkedPumpPrototype())){
 if(small!==512)return null;
 try{const [pairs,mesh]=await Promise.all([Promise.all(PUMP_KEYS.map(async key=>{const d=PILOT_MATERIALS[key],b=new Uint8Array(await read(d.file)),h=[...new Uint8Array(await crypto.subtle.digest('SHA-256',b))].map(x=>x.toString(16).padStart(2,'0')).join('');if(b.length!==d.bytes||h!==d.sha256)throw Error('Pump atlas integrity');return [key,unpackPilot(key,b,512)]})),loadMesh()]);
 if(!mesh||mesh.make(0).filter(p=>p.material.startsWith('pilot_pump_')).reduce((n,p)=>n+p.indices.length/3,0)!==2660)throw Error('Pump mesh integrity');
 return Object.fromEntries(pairs);
 }catch{return null}
}
export function createSceneTrialMaterials(gl,create,coconut,banyan,pump){
 const build=p=>createVegetationTrialMaterials(gl,(c,b)=>create(c,b,p),coconut,banyan);
 const stock=()=>({...build(false),pumpReady:false});
 if(!pump)return stock();
 let r;
 try{r=build(true);const m=r.materials;
 if(gl.isContextLost?.()||gl.getError()!==gl.NO_ERROR)throw Error('Pump allocation');
 for(const key of PUMP_KEYS){m.set(key,pump[key]);if(gl.getError()!==gl.NO_ERROR)throw Error('Pump upload');}
 m.finish();if(gl.getError()!==gl.NO_ERROR||gl.isContextLost?.())throw Error('Pump mip finish');
 return {...r,pumpReady:true};
 }catch{if(r){for(const t of Object.values(r.materials.arrays))gl.deleteTexture(t);gl.deleteTexture(r.materials.macro)}return stock()}
}
