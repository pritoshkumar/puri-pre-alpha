// Explicit test candidate only. The renderer never selects a new tree before exact asset SHA and upload checks.
// Existing texture paths and base/default pilot allocation unchanged; low quality keeps stock.
import { PILOT_MATERIALS, unpackPilot } from '../materials/pilot.js';
export const COCONUT_KEYS=Object.freeze(['pilot_coconut_frond','pilot_coconut_solid']);
export async function checkedCoconutMaps(read,size){
 if(size!==1024)return null;
 try{
  const pairs=await Promise.all(COCONUT_KEYS.map(async key=>{
   const def=PILOT_MATERIALS[key],b=new Uint8Array(await read(def.file));
   if(b.length!==def.bytes)throw Error('coconut atlas byte size');
   const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',b))].map(x=>x.toString(16).padStart(2,'0')).join('');
   if(hash!==def.sha256)throw Error('coconut atlas SHA');
   return [key,unpackPilot(key,b,size)];
  }));
  return Object.fromEntries(pairs);
 }catch{return null}
}
export function uploadCoconutCanary(gl,materials,maps){
 if(!maps)return false;
 try{
  if(gl.getError()!==gl.NO_ERROR)return false;
  for(const key of COCONUT_KEYS){
   const map=maps[key];if(!map||map.color.length!==1024*1024*4||map.relief.length!==1024*1024*4)return false;
   materials.set(key,map);if(gl.getError()!==gl.NO_ERROR)return false;
  }
  // Initial actual texture array mip build before the isolated worker flag is issued.
  materials.finish();
  return gl.getError()===gl.NO_ERROR;
 }catch{return false}
 finally{for(const key of COCONUT_KEYS)materials.missing.delete(key)}
}
// The factory is scoped to initial startup. A failed explicit trial deletes only its own newly created arrays,
// then allocates the original material set; no new worker/prototype flag is issued.
export function createCoconutTrialMaterials(gl,create,maps){
 if(!maps)return {materials:create(false),coconutReady:false};
 const materials=create(true);
 if(uploadCoconutCanary(gl,materials,maps))return {materials,coconutReady:true};
 for(const texture of Object.values(materials.arrays))gl.deleteTexture(texture);
 gl.deleteTexture(materials.macro);
 return {materials:create(false),coconutReady:false};
}
