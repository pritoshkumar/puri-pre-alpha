/* Separate private Jagamohana hall: exact historical LOD2 art, own physics and
   graphics lifecycle. No city movement, location, storage or real visitor route. */
import {loadJagamohana} from './jagamohana_asset.js';
import {createJagamohanaPhysics} from './jagamohana_physics.js';
import {createJagamohanaGL} from './jagamohana_gl.js';

export async function prepareJagamohana(signal){
  const {model,collision}=await loadJagamohana(signal);
  const bitmaps=[];let consumed=false;
  function dispose(){for(const b of bitmaps)b.close();bitmaps.length=0;}
  try{
    if(signal.aborted)throw Error('Study cancelled');
    // Decode the original embedded JPEG bytes directly. No URL creation, no
    // transformed bitmap, no fallback image and no CSP change.
    for(const image of model.images){
      const bitmap=await createImageBitmap(new Blob([image.bytes],{type:image.mime}),{
        colorSpaceConversion:'none',imageOrientation:'none',premultiplyAlpha:'none'
      });
      bitmaps.push(bitmap);
      if(bitmap.width!==512||bitmap.height!==512)throw Error('Embedded image dimensions mismatch');
      if(signal.aborted)throw Error('Study cancelled');
    }
    return {dispose,open(root,onExit,onError){
      if(consumed||signal.aborted)throw Error('Study unavailable');
      consumed=true;
      try{return openRoom(root,onExit,onError,model,collision,bitmaps);}
      finally{dispose();}
    }};
  }catch(error){dispose();throw error;}
}
function normalize(v){const t=Math.hypot(...v);return v.map(x=>x/t)}
function cross(a,b){return[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]}
function dot(a,b){return a.reduce((s,v,i)=>s+v*b[i],0)}
function persp(aspect){const f=1/Math.tan(35*Math.PI/180),n=.035,a=60;return [f/aspect,0,0,0,0,f,0,0,0,0,(a+n)/(n-a),-1,0,0,2*a*n/(n-a),0]}
function look(eye,forward){const z=forward.map(v=>-v),x=normalize(cross([0,1,0],z)),y=cross(z,x);return [x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,-dot(x,eye),-dot(y,eye),-dot(z,eye),1]}
function mul(a,b){const out=new Float32Array(16);for(let c=0;c<4;c++)for(let r=0;r<4;r++)for(let k=0;k<4;k++)out[c*4+r]+=a[k*4+r]*b[c*4+k];return out}
function openRoom(root,onExit,onError,model,collision,bitmaps){
  const surface=root.querySelector('#jaga-surface'),loc=root.querySelector('#jaga-loc'),reset=root.querySelector('#jaga-reset'),back=root.querySelector('#jaga-return');
  if(!surface||!loc||!reset||!back||surface.childElementCount)throw Error('Room elements unavailable');
  const physics=createJagamohanaPhysics(collision);
  const canvas=document.createElement('canvas');canvas.id='jaga-view';canvas.tabIndex=0;canvas.setAttribute('aria-label','Walkable historical Jagamohana interpretation');
  const abort=new AbortController(),signal=abort.signal,keys=new Set();
  const on=(target,name,fn,opts={})=>target.addEventListener(name,fn,{...opts,signal});
  const exterior=document.getElementById('view'),priorInert=exterior?.inert;
  // Interpretative overview from the documented central aisle, not a real visitor entrance.
  // Stand inside the closed model, with clear floor and look across the four central supports.
  const overview={x:0,z:4.6,yaw:0,pitch:.45};
  if(!physics.free(overview.x,overview.z,collision.playerRadius+.025))throw Error('Overview is not on clear study floor');
  let state={x:overview.x,z:overview.z},yaw=overview.yaw,pitch=overview.pitch,last=0,drag=null,raf=0,disposed=false,renderer=null;
  function clear(){keys.clear();drag=null;last=0;}
  function dispose(){
    if(disposed)return;disposed=true;abort.abort();if(raf)cancelAnimationFrame(raf);clear();
    try{renderer?.dispose();}finally{canvas.remove();if(exterior)exterior.inert=priorInert;}
  }
  function frame(t){
    if(disposed)return;
    try{
      const dt=Math.min(.1,Math.max(0,last?(t-last)/1000:0));last=t;
      yaw+=(Number(keys.has('ArrowLeft'))-Number(keys.has('ArrowRight')))*dt*1.55;
      pitch=Math.max(-1.25,Math.min(1.25,pitch+(Number(keys.has('ArrowUp'))-Number(keys.has('ArrowDown')))*dt*1.25));
      const f=Number(keys.has('KeyW'))-Number(keys.has('KeyS')),r=Number(keys.has('KeyD'))-Number(keys.has('KeyA'));
      state=physics.move(state,-Math.sin(yaw)*f+Math.cos(yaw)*r,-Math.cos(yaw)*f-Math.sin(yaw)*r,dt,keys.has('ShiftLeft')||keys.has('ShiftRight'));
      const width=Math.max(1,Math.round(canvas.clientWidth*Math.min(2,devicePixelRatio))),height=Math.max(1,Math.round(canvas.clientHeight*Math.min(2,devicePixelRatio)));
      if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}
      const eye=[state.x,collision.eye,state.z],forward=[-Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),-Math.cos(yaw)*Math.cos(pitch)];
      renderer.draw(mul(persp(width/height),look(eye,forward)),eye,width,height);
      loc.textContent=state.x.toFixed(1)+' m east, '+(-state.z).toFixed(1)+' m north (study coordinates)';
      raf=requestAnimationFrame(frame);
    }catch(error){dispose();onError(error);}
  }
  try{
    if(exterior)exterior.inert=true;
    surface.append(canvas);
    const gl=canvas.getContext('webgl2',{antialias:true,alpha:false});
    if(!gl)throw Error('WebGL2 unavailable for exact indexed model');
    on(canvas,'webglcontextlost',e=>{e.preventDefault();dispose();onError(Error('Historical room graphics context lost'));});
    renderer=createJagamohanaGL(gl,model,bitmaps);
    const allowed=new Set(['KeyW','KeyA','KeyS','KeyD','ShiftLeft','ShiftRight','ArrowLeft','ArrowRight','ArrowUp','ArrowDown']);
    on(window,'keydown',e=>{
      if(disposed||e.ctrlKey||e.altKey||e.metaKey)return;
      if(e.code==='Escape'){e.preventDefault();e.stopImmediatePropagation();if(!e.repeat)onExit();return;}
      if(e.code==='Tab'){
        const list=[canvas,reset,back],from=list.indexOf(document.activeElement);
        const next=from<0?0:(from+(e.shiftKey?-1:1)+list.length)%list.length;
        e.preventDefault();e.stopImmediatePropagation();list[next].focus();return;
      }
      if(allowed.has(e.code)){e.preventDefault();e.stopImmediatePropagation();keys.add(e.code);}
    },{capture:true});
    on(window,'keyup',e=>{keys.delete(e.code);if(allowed.has(e.code))e.stopImmediatePropagation();},{capture:true});
    on(window,'blur',clear);
    on(document,'visibilitychange',()=>{if(document.hidden)clear();});
    on(canvas,'pointerdown',e=>{if(!e.isPrimary||e.button!==0)return;drag={id:e.pointerId,x:e.clientX,y:e.clientY};canvas.setPointerCapture(e.pointerId);canvas.focus();});
    on(canvas,'pointermove',e=>{if(drag?.id!==e.pointerId)return;yaw-=(e.clientX-drag.x)*.004;pitch+=(drag.y-e.clientY)*.004;drag.x=e.clientX;drag.y=e.clientY;pitch=Math.max(-1.25,Math.min(1.25,pitch));});
    for(const type of ['pointerup','pointercancel','lostpointercapture'])on(canvas,type,e=>{if(drag?.id===e.pointerId)drag=null;});
    on(reset,'click',()=>{state={x:overview.x,z:overview.z};yaw=overview.yaw;pitch=overview.pitch;clear();canvas.focus();});
    on(back,'click',onExit);
    raf=requestAnimationFrame(frame);
    return {dispose,focus:()=>canvas.focus()};
  }catch(error){dispose();throw error;}
}
