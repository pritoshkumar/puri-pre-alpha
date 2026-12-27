// Authenticated full leaf mip chain and due-to-modeled-site mesh.
import{PILOT_MATERIALS,unpackPilot}from'../materials/pilot.js';
import{createCoconutTrialMaterials,uploadCoconutCanary}from'./coconut_canary_gate.js';
const BARK='pilot_banyan_v2_bark',LEAF='pilot_banyan_v2_leaf';
export const BANYAN_KEYS=Object.freeze([BARK,LEAF]);
const HASH='30eb9c559640099ec901b1df59567019dfe1c86657c52ae453fac68a2a2e1f9e';
async function exact(read,file,size,sha){const b=new Uint8Array(await read(file));const h=[...new Uint8Array(await crypto.subtle.digest('SHA-256',b))].map(x=>x.toString(16).padStart(2,'0')).join('');if(b.length!==size||h!==sha)throw Error('Banyan asset integrity '+file);return b;}
export async function checkedBanyanMaps(read,big,small,loadMesh=()=>import('../plots/banyan_canary_mesh.js').then(m=>m.checkedBanyanPrototype())){
 if(big!==1024||small!==512)return null;
 try{const [bark,leaf,chain,mesh]=await Promise.all([...BANYAN_KEYS.map(k=>{let d=PILOT_MATERIALS[k];return exact(read,d.file,d.bytes,d.sha256)}),exact(read,'banyan_leaf_mips.bin',11184808,HASH),loadMesh()]);
  if(!mesh||mesh.make(0).reduce((n,p)=>n+p.indices.length/3,0)!==5426)throw Error('Banyan mesh');
  let offset=0;const levels=[];for(let size=1024;size>=1;size/=2){const n=size*size*4;levels.push({size,color:chain.slice(offset,offset+n),relief:chain.slice(offset+n,offset+2*n)});offset+=2*n}
  if(offset!==chain.length||!leaf.every((v,i)=>v===chain[i]))throw Error('Banyan mip0 mismatch');
  return {maps:{[BARK]:unpackPilot(BARK,bark,512),[LEAF]:unpackPilot(LEAF,leaf,1024)},levels};
 }catch{return null}
}
export function createVegetationTrialMaterials(gl,create,coconutMaps,banyan){
 const stock=()=>({...createCoconutTrialMaterials(gl,c=>create(c,false),coconutMaps),banyanReady:false});
 if(!banyan)return stock();
 let materials;
 try{materials=create(Boolean(coconutMaps),true);
  if(gl.isContextLost?.()||gl.getError()!==gl.NO_ERROR)throw Error('Banyan allocation');
  if(coconutMaps&&!uploadCoconutCanary(gl,materials,coconutMaps))throw Error('Coconut upload');
  for(const key of BANYAN_KEYS){materials.set(key,banyan.maps[key]);if(gl.getError()!==gl.NO_ERROR)throw Error('Banyan base upload')}
  materials.installBanyanMips(banyan.levels);materials.finish();
  if(gl.isContextLost?.()||gl.getError()!==gl.NO_ERROR)throw Error('Banyan mip upload');
  return {materials,coconutReady:Boolean(coconutMaps),banyanReady:true};
 }catch{
  if(materials){for(const t of Object.values(materials.arrays))gl.deleteTexture(t);gl.deleteTexture(materials.macro)}
  return stock();
 }
}
