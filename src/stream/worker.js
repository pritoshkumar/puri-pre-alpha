// Entry point of the page's workers: receives {id}, answers {id, result} or {id, error}.

import { withoutModelledPumps } from '../shared/modelled_pumps.js';
import { pilotOf } from '../shared/pilot.js';
import { loadModules } from '../world/modules.js';
import { WorldData, httpReader } from '../world/world_data.js';
import { PieceBuilder } from './piece_builder.js';

const at = (path) => new URL(path, import.meta.url);

const ready = (async () => {
  const [world, { modules, missing }, font] = await Promise.all([
    WorldData.open(httpReader(at('../../data/world/'))),
    loadModules(),
    httpReader(at('../../vendor/fonts/'))('NotoSansOriya-Bold.ttf'),
  ]);
  if (missing.length) throw new Error(`parts of the program are missing or damaged: ${missing.join('; ')}`);
  // The page hands its choice on in the address of its helpers.
  const query=new URL(import.meta.url).searchParams;
  const { surface } = pilotOf(new URL(import.meta.url).search);
  let coconut=false;
  if(surface&&query.get('coconut')==='trial-ready'){
    try{const {COCONUT_PROTOTYPES}=await import('../plots/coconut_canary_meshes.js');for(const [name,make]of Object.entries(COCONUT_PROTOTYPES))modules.prototypes[name]={make,sway:make.sway};coconut=true;}catch{/* old native prototypes remain */}
  }
  let banyan=false;
  if(surface&&query.get('banyan')==='trial-ready'){
    const {checkedBanyanPrototype}=await import('../plots/banyan_canary_mesh.js');
    modules.prototypes['plot/banyan_v2_canary']=await checkedBanyanPrototype();banyan=true;
  }
  const noPumps=withoutModelledPumps(new URL(import.meta.url).search);
  let pump=false;
  if(!noPumps&&surface&&query.get('pump')==='trial-ready'){
    const {checkedPumpPrototype}=await import('../street/pump_canary_mesh.js');
    modules.prototypes.street_hand_pump_canary=await checkedPumpPrototype();pump=true;
  }
  return new PieceBuilder(world, modules, { font, pilot: surface ? httpReader(at('../../assets/surface-pilot/')) : null, coconut,banyan,pump,noPumps });
})();
ready.catch(() => {}); // every job reports it

self.onmessage = async ({ data: { id } }) => {
  try {
    if(id==='!trial-ready'){const r=await ready;self.postMessage({id,result:{banyan:r.banyan===true,pump:r.pump===true}});return;}
    const { result, transfer } = await (await ready).build(id);
    self.postMessage({ id, result }, transfer);
  } catch (error) {
    self.postMessage({ id, error: String(error?.stack ?? error) });
  }
};
