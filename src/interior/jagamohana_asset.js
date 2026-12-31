/* Exact private P69-R2 historic square LOD2 runtime adapter, not a general glTF loader. */
export const GLB_SHA='9169bb11a6d46efb9b863f75993df7adaecefb3d315a6030eed6dbcad470e8db';
export const COLLISION_SHA='3bb8d4eb80bfb605ef58fb4f51c1da4cdd646ddb1d5c8dc9f38c35df6a9403e5';
const glbURL=new URL('./jagamohana/Jagamohana_P69R2_SquareShafts_HistoricalText_LOD2.glb',import.meta.url);
const collisionURL=new URL('./jagamohana/COLLISION.json',import.meta.url);
const check=(ok,message)=>{if(!ok)throw Error('Jagamohana source: '+message)};
const text=new TextDecoder('utf-8',{fatal:true});
const sha=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('');
const byteEq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export async function pinnedBytes(url,expected,size,signal){
  const res=await fetch(url,{signal,redirect:'error',credentials:'same-origin'});
  check(res.ok,'response failed');
  const b=await res.arrayBuffer();
  check(b.byteLength===size,'byte length mismatch');
  check(await sha(b)===expected,'SHA-256 mismatch');
  return b;
}
export function parseJagamohanaGLB(b){
  check(b instanceof ArrayBuffer&&b.byteLength===4605152,'GLB size');
  const d=new DataView(b);
  check(d.getUint32(0,true)===0x46546c67&&d.getUint32(4,true)===2&&d.getUint32(8,true)===b.byteLength,'GLB header');
  const n=d.getUint32(12,true);check(n%4===0&&d.getUint32(16,true)===0x4e4f534a,'JSON chunk');
  const end=20+n,bl=d.getUint32(end,true);check(d.getUint32(end+4,true)===0x004e4942&&end+8+bl===b.byteLength,'BIN chunk');
  const g=JSON.parse(text.decode(new Uint8Array(b,20,n))),start=end+8;
  check(!g.extensions&&!g.extensionsUsed&&!g.extensionsRequired&&g.asset.version==='2.0','no extensions');
  check(g.buffers.length===1&&!g.buffers[0].uri&&bl-g.buffers[0].byteLength>=0&&bl-g.buffers[0].byteLength<=3,'single embedded buffer');
  check(g.scenes.length===1&&g.scene===0&&byteEq(g.scenes[0].nodes,[0])&&g.nodes.length===48,'single exact scene');
  check(byteEq(g.nodes[0].children,Array.from({length:47},(_,i)=>i+1)),'all 47 mesh nodes');
  check(g.nodes[0].extras.variant==='SquareShafts_HistoricalText'&&g.nodes[0].extras.lod===2,'historical square LOD2 only');
  for(const node of g.nodes)check(!node.matrix&&!node.translation&&!node.rotation&&!node.scale&&!node.skin&&!node.camera&&!node.extensions,'identity node transform');
  const view=i=>{
    const v=g.bufferViews[i],off=v.byteOffset??0;
    check(v.buffer===0&&!v.byteStride&&Number.isInteger(off)&&Number.isInteger(v.byteLength)&&off>=0&&off+v.byteLength<=g.buffers[0].byteLength,'buffer view bounds');
    return new Uint8Array(b,start+off,v.byteLength);
  };
  const accessor=(i,type,component)=>{
    const a=g.accessors[i],v=view(a.bufferView),off=a.byteOffset??0,dim={SCALAR:1,VEC2:2,VEC3:3}[type];
    check(a.type===type&&a.componentType===component&&!a.sparse&&!a.normalized&&Number.isInteger(a.count)&&a.count>0,'accessor format');
    check((v.byteOffset+off)%4===0&&off>=0&&off+a.count*dim*4===v.byteLength,'tight exact accessor');
    return component===5125?new Uint32Array(b,v.byteOffset+off,a.count*dim):new Float32Array(b,v.byteOffset+off,a.count*dim);
  };
  check(g.meshes.length===47&&g.accessors.length===188&&g.bufferViews.length===200,'exact inventory');
  let triangles=0,vertices=0;
  const primitives=g.nodes[0].children.map((id,i)=>{
    const node=g.nodes[id],m=g.meshes[node.mesh];
    check(node.mesh===i&&!node.children&&m.primitives.length===1,'one indexed primitive per node');
    const p=m.primitives[0],a=p.attributes;
    check((p.mode??4)===4&&byteEq(Object.keys(a).sort(),['NORMAL','POSITION','TEXCOORD_0'])&&!p.targets&&!p.extensions,'triangle attributes');
    const positions=accessor(a.POSITION,'VEC3',5126),normals=accessor(a.NORMAL,'VEC3',5126),uvs=accessor(a.TEXCOORD_0,'VEC2',5126),indices=accessor(p.indices,'SCALAR',5125);
    check(positions.length===normals.length&&uvs.length*3===positions.length*2&&indices.length%3===0,'attribute counts');
    check(positions.every(Number.isFinite)&&normals.every(Number.isFinite)&&uvs.every(Number.isFinite)&&indices.every(j=>j<positions.length/3),'finite attributes/index bounds');
    check(Number.isInteger(p.material)&&p.material>=0&&p.material<5,'material map');
    vertices+=positions.length/3;triangles+=indices.length/3;
    return {name:node.name,positions,normals,uvs,indices,material:p.material};
  });
  check(vertices===90343&&triangles===59936,'exact vertex/triangle count');
  check(g.materials.length===5&&g.textures.length===12&&g.images.length===12&&g.samplers.length===1,'material/image count');
  const sampler=g.samplers[0];
  check(byteEq(sampler,{magFilter:9729,minFilter:9987,wrapS:10497,wrapT:10497}),'original sampler');
  const images=g.images.map((im,i)=>{
    check(im.mimeType==='image/jpeg'&&!im.uri&&im.bufferView===i,'original embedded image reference');
    check(byteEq(g.textures[i],{source:i,sampler:0}),'original image/sampler mapping');
    return {name:im.name,bytes:view(im.bufferView),mime:im.mimeType,srgb:i%3===0};
  });
  const materials=g.materials.map((m,i)=>{
    const p=m.pbrMetallicRoughness;
    check(!m.extensions&&!m.alphaMode&&!m.doubleSided&&!m.emissiveTexture,'opaque original material');
    if(i<4){
      check(p.baseColorTexture.index===3*i&&m.normalTexture.index===3*i+1&&p.metallicRoughnessTexture.index===3*i+2&&m.occlusionTexture.index===3*i+2&&p.metallicFactor===0&&p.roughnessFactor===1,'exact base/normal/ORM material');
      check(Object.keys(p.baseColorTexture).length===1&&Object.keys(m.normalTexture).length===1&&Object.keys(p.metallicRoughnessTexture).length===1&&Object.keys(m.occlusionTexture).length===1,'no texture transforms');
      return {name:m.name,textured:true,baseFactor:[1,1,1,1],metal:0,rough:1,base:3*i,normal:3*i+1,orm:3*i+2};
    }
    check(byteEq(p.baseColorFactor,[.13,.095,.072,1])&&p.metallicFactor===.35&&p.roughnessFactor===.82&&!p.baseColorTexture&&!m.normalTexture&&!p.metallicRoughnessTexture&&!m.occlusionTexture,'iron exact untextured factor');
    return {name:m.name,textured:false,baseFactor:p.baseColorFactor,metal:p.metallicFactor,rough:p.roughnessFactor};
  });
  return {primitives,images,materials,sampler,triangles,vertices};
}
export function parseCollision(b){
  const c=JSON.parse(text.decode(b));
  check(c.units==='m'&&c.innerHalf===5.38&&c.playerRadius===.28&&c.eye===1.62&&c.walkSpeed===1.4&&c.runSpeed===4&&byteEq(c.openings,[])&&byteEq(c.boxes,[[-3.45,-3.45,-1.75,-1.75],[-3.45,1.75,-1.75,3.45],[1.75,-3.45,3.45,-1.75],[1.75,1.75,3.45,3.45]]),'closed exact historical room collision');
  return c;
}
export async function loadJagamohana(signal){
  const [model,collision]=await Promise.all([pinnedBytes(glbURL,GLB_SHA,4605152,signal),pinnedBytes(collisionURL,COLLISION_SHA,426,signal)]);
  return {model:parseJagamohanaGLB(model),collision:parseCollision(collision)};
}
