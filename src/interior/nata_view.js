// Private historical interpretation: original Nata mesh, physics, shaders and camera math.
// Room coordinates are separate from Puri world; never use or save the city simulation.
import './garudastambha.js'; // composes the original room data before the unchanged native collision module
import './physics.js';

export function openNataRoom(root, onExit, onError) {
  const h=globalThis.HALL, phys=globalThis.HallPhysics;
  const surface=root.querySelector('#nata-surface'), loc=root.querySelector('#nata-loc');
  const reset=root.querySelector('#nata-reset'), back=root.querySelector('#nata-return');
  if(!surface||!loc||!reset||!back)throw Error('Interior elements missing');
  if(surface.childElementCount)throw Error('Interior already open');
  const canvas=document.createElement('canvas');
  canvas.id='nata-view';canvas.tabIndex=0;canvas.setAttribute('aria-label','Walkable Nata Mandapa historical interpretation');
  const abort=new AbortController(), signal=abort.signal;
  let disposed=false, raf=0, gl=null, program=null, drag=null;
  const buffers=[], shaders=[], keys=new Set();
  const on=(target,name,fn,opts={})=>target.addEventListener(name,fn,{...opts,signal});
  const exterior=document.getElementById('view');
  const priorInert=exterior?.inert;
  function clear(){keys.clear();drag=null;last=0;}
  function dispose(){
    if(disposed)return;
    disposed=true;abort.abort();if(raf)cancelAnimationFrame(raf);
    clear();
    try {
      if(gl){
        for(const b of buffers)gl.deleteBuffer(b);
        for(const s of shaders)gl.deleteShader(s);
        if(program)gl.deleteProgram(program);
      }
    } finally {
      canvas.remove();
      if(exterior)exterior.inert=priorInert;
    }
  }
  // Safe overview from the clear central aisle, not a real visitor entrance.
  const overview={x:0,z:8.6,yaw:0,pitch:.23};
  if(!phys.free(overview.x,overview.z,h.playerRadius+.025))throw Error('Nata overview is not on clear study floor');
  let state={x:overview.x,z:overview.z},yaw=overview.yaw,pitch=overview.pitch,last=0;
  try {
    if(exterior)exterior.inert=true;
    surface.append(canvas);
    gl=canvas.getContext('webgl',{antialias:true,alpha:false});
    if(!gl)throw Error('Interior WebGL unavailable');
    on(canvas,'webglcontextlost',e=>{e.preventDefault();dispose();onError(Error('Interior graphics context lost'));});
const vert='attribute vec3 position;attribute vec3 normal;attribute vec3 color;uniform mat4 vp;varying vec3 n;varying vec3 c;varying vec3 p;void main(){n=normal;c=color;p=position;gl_Position=vp*vec4(position,1.0);}';
// Original material colors remain. Smooth original neutral stone mottle,
// light from a hypothetical study key (not a claim about real lamps), and
// floor contact tied strictly to the actual collision footprints.
const rects=h.obstacles.map(o=>`d=min(d,rectDist(p.xz,vec4(${o.rect.map(v=>Number(v).toFixed(6)).join(',')})));`).join('');
const frag=`precision highp float;
varying vec3 n;varying vec3 c;varying vec3 p;uniform vec3 eye;
uniform bool studyLighting;
float hash3(vec3 a){a=fract(a*.1031);a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
float valueNoise(vec3 a){vec3 i=floor(a),f=fract(a);f=f*f*(3.0-2.0*f);
 return mix(mix(mix(hash3(i),hash3(i+vec3(1,0,0)),f.x),mix(hash3(i+vec3(0,1,0)),hash3(i+vec3(1,1,0)),f.x),f.y),
 mix(mix(hash3(i+vec3(0,0,1)),hash3(i+vec3(1,0,1)),f.x),mix(hash3(i+vec3(0,1,1)),hash3(i+vec3(1)),f.x),f.y),f.z);}
float rectDist(vec2 v,vec4 b){return length(max(max(b.xy-v,v-b.zw),vec2(0.0)));}
void main(){
 vec3 nn=normalize(n);
 if(!studyLighting){
   float key=max(0.0,dot(nn,normalize(vec3(.5,.6,.3))));float spot=max(0.0,dot(nn,normalize(eye-p)))/(1.0+.06*length(eye-p));
   mediump float grain=fract(sin(dot(floor(p*65.0),vec3(12.9898,78.233,51.7)))*43758.5453);
   vec3 v=c*(.50+.38*key+.26*spot)*(.90+.17*grain);gl_FragColor=vec4(pow(v,vec3(.4545)),1.0);return;
 }
 float mottling=.82+.22*valueNoise(p*1.7)+.12*valueNoise(p*18.0);
 vec3 keyDir=normalize(vec3(-3.1,2.8,5.5)-p);
 float key=max(0.0,dot(nn,keyDir));
 float fill=max(0.0,dot(nn,normalize(vec3(.45,.25,-.65))));
 float contact=1.0;
 if(nn.y>.35 && p.y<.32){
   float d=100.0;${rects}
   contact=1.0-.30*(1.0-smoothstep(.02,.72,d))*(1.0-smoothstep(.01,.30,p.y));
 }
 vec3 v=c*mottling*(.48*contact+.70*key+.16*fill);
 gl_FragColor=vec4(pow(max(v,vec3(0.0)),vec3(.4545)),1.0);
}`;
function shader(kind,src){const s=gl.createShader(kind);if(!s)throw Error('No shader');shaders.push(s);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s}
program=gl.createProgram();if(!program)throw Error('No program');gl.attachShader(program,shader(gl.VERTEX_SHADER,vert));gl.attachShader(program,shader(gl.FRAGMENT_SHADER,frag));gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));gl.useProgram(program);
for(const a of ['position','normal','color']){const buf=gl.createBuffer();if(!buf)throw Error('No buffer');buffers.push(buf);gl.bindBuffer(gl.ARRAY_BUFFER,buf);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(h[a]),gl.STATIC_DRAW);const loc=gl.getAttribLocation(program,a);if(loc<0)throw Error('Attribute unavailable');gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,3,gl.FLOAT,false,0,0)}
gl.enable(gl.DEPTH_TEST);gl.clearColor(.11,.1,.085,1);
const uVP=gl.getUniformLocation(program,'vp'),uEye=gl.getUniformLocation(program,'eye'),uLight=gl.getUniformLocation(program,'studyLighting');
if(uVP===null||uEye===null||uLight===null)throw Error('Uniform unavailable');
function normalize(v){const t=Math.hypot(...v);return v.map(x=>x/t)}
function cross(a,b){return[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]}
function dot(a,b){return a.reduce((s,v,i)=>s+v*b[i],0)}
function persp(aspect){const f=1/Math.tan(35*Math.PI/180),n=.035,a=60;return [f/aspect,0,0,0,0,f,0,0,0,0,(a+n)/(n-a),-1,0,0,2*a*n/(n-a),0]}
function look(eye,forward){const z=forward.map(v=>-v),x=normalize(cross([0,1,0],z)),y=cross(z,x);return [x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,-dot(x,eye),-dot(y,eye),-dot(z,eye),1]}
function mul(a,b){const out=new Float32Array(16);for(let c=0;c<4;c++)for(let r=0;r<4;r++)for(let k=0;k<4;k++)out[c*4+r]+=a[k*4+r]*b[c*4+k];return out}
const allowed=new Set(['KeyW','KeyA','KeyS','KeyD','ShiftLeft','ShiftRight','ArrowLeft','ArrowRight','ArrowUp','ArrowDown']);
on(window,'keydown',e=>{
  if(disposed||e.ctrlKey||e.altKey||e.metaKey)return;
  if(e.code==='Escape'){e.preventDefault();e.stopImmediatePropagation();if(!e.repeat)onExit();return;}
  if(e.code==='Tab'){
    const list=[canvas,reset,back]; const from=list.indexOf(document.activeElement);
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
function frame(t){
 if(disposed)return;
 try {
 let dt=Math.min(.1,Math.max(0,last?(t-last)/1000:0));last=t;
 yaw+=(Number(keys.has('ArrowLeft'))-Number(keys.has('ArrowRight')))*dt*1.55;pitch=Math.max(-1.25,Math.min(1.25,pitch+(Number(keys.has('ArrowUp'))-Number(keys.has('ArrowDown')))*dt*1.25));
 const f=Number(keys.has('KeyW'))-Number(keys.has('KeyS')),r=Number(keys.has('KeyD'))-Number(keys.has('KeyA'));
 state=phys.move(state,-Math.sin(yaw)*f+Math.cos(yaw)*r,-Math.cos(yaw)*f-Math.sin(yaw)*r,dt,keys.has('ShiftLeft')||keys.has('ShiftRight'));
 const width=Math.max(1,Math.round(canvas.clientWidth*Math.min(2,devicePixelRatio))),height=Math.max(1,Math.round(canvas.clientHeight*Math.min(2,devicePixelRatio)));if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height}gl.viewport(0,0,width,height);
 const eye=[state.x,h.eyeHeight,state.z],forward=[-Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),-Math.cos(yaw)*Math.cos(pitch)];
 gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.uniformMatrix4fv(uVP,false,mul(persp(width/height),look(eye,forward)));gl.uniform3fv(uEye,eye);gl.uniform1i(uLight,1);gl.drawArrays(gl.TRIANGLES,0,h.position.length/3);
 loc.textContent=state.x.toFixed(1)+' m east, '+(-state.z).toFixed(1)+' m north (study coordinates)';
 raf=requestAnimationFrame(frame)
 } catch(error) { dispose(); onError(error); }
}
    raf=requestAnimationFrame(frame);
    return {dispose,focus:()=>canvas.focus()};
  } catch(error) { dispose(); throw error; }
}
