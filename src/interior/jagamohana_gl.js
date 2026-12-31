/* Native WebGL2 exact indexed geometry adapter: original base, tangent normal and
   ORM textures/factors; neutral illustrative lighting, not a surveyed hall light. */
const vert = "#version 300 es\nprecision highp float;\nlayout(location=0) in vec3 position;\nlayout(location=1) in vec3 normal;\nlayout(location=2) in vec2 uv;\nuniform mat4 vp;\nout vec3 p;\nout vec3 n;\nout vec2 st;\nvoid main(){p=position;n=normal;st=uv;gl_Position=vp*vec4(position,1.0);}";
const frag = "#version 300 es\nprecision highp float;\nin vec3 p;\nin vec3 n;\nin vec2 st;\nuniform vec3 eye;\nuniform sampler2D baseMap;\nuniform sampler2D normalMap;\nuniform sampler2D ormMap;\nuniform bool textured;\nuniform bool studyLighting;\nuniform vec4 baseFactor;\nuniform float metalFactor;\nuniform float roughFactor;\nout vec4 color;\nconst float PI=3.14159265359;\nvec3 srgb(vec3 c){return mix(12.92*c,1.055*pow(max(c,vec3(0.0)),vec3(1.0/2.4))-.055,step(vec3(.0031308),c));}\nvoid main(){\n  vec3 base=baseFactor.rgb;\n  vec3 N=normalize(n);\n  float metal=metalFactor,rough=roughFactor,ao=1.0;\n  if(textured){\n    base*=texture(baseMap,st).rgb;\n    vec3 orm=texture(ormMap,st).rgb;\n    ao=orm.r;rough*=orm.g;metal*=orm.b;\n    vec3 mapN=texture(normalMap,st).rgb*2.0-1.0;\n    // UV derivative tangent frame: original source has no tangent attribute.\n    // Mirrored UVs retain their handedness. Degenerate screen derivatives use\n    // the original geometric normal (the exact source UV triangles are nonzero).\n    vec3 qx=dFdx(p),qy=dFdy(p);\n    vec2 tx=dFdx(st),ty=dFdy(st);\n    float det=tx.x*ty.y-tx.y*ty.x;\n    if(abs(det)>1.e-14){\n      vec3 T=(qx*ty.y-qy*tx.y)/det;\n      vec3 B=(qy*tx.x-qx*ty.x)/det;\n      T-=N*dot(N,T);\n      if(dot(T,T)>1.e-14){\n        T=normalize(T);B-=N*dot(N,B)+T*dot(T,B);\n        if(dot(B,B)>1.e-14)N=normalize(mat3(T,normalize(B),N)*mapN);\n      }\n    }\n  }\n  rough=clamp(rough,.045,1.0);metal=clamp(metal,0.0,1.0);\n  vec3 V=normalize(eye-p),L=studyLighting?normalize(vec3(-2.6,8.4,3.4)-p):normalize(vec3(.35,.82,.39));\n  vec3 H=normalize(V+L+vec3(1.e-8));\n  float nl=max(dot(N,L),0.0),nv=max(dot(N,V),.001),nh=max(dot(N,H),0.0),vh=max(dot(V,H),0.0);\n  float a2=rough*rough*rough*rough,t=nh*nh*(a2-1.0)+1.0;\n  float D=a2/max(PI*t*t,1.e-6),k=(rough+1.0)*(rough+1.0)/8.0;\n  float G=nl/(nl*(1.0-k)+k)*nv/(nv*(1.0-k)+k);\n  vec3 F0=mix(vec3(.04),base,metal),F=F0+(1.0-F0)*pow(1.0-vh,5.0);\n  vec3 direct=((1.0-F)*(1.0-metal)*base/PI+D*G*F/max(4.0*nl*nv,.001))*nl*1.25;\n  // Only floor contact near the four exact support footprints; no invented fixtures or ornament.\n  float contact=1.0;\n  if(studyLighting && N.y>.4){\n    vec2 outside=max(abs(abs(p.xz)-vec2(2.60))-vec2(.85),vec2(0.0));\n    float reach=length(outside);\n    float floorMask=1.0-smoothstep(.03,.32,p.y);\n    contact=1.0-.27*floorMask*(1.0-smoothstep(0.0,.65,reach));\n  }\n  vec3 ambient=(base*(1.0-metal)+F0*.25)*((studyLighting?.30:.47)*ao*contact);\n  vec3 fill=base*(1.0-metal)*((studyLighting?.08:.16)*max(dot(N,V),0.0));\n  color=vec4(srgb(clamp(ambient+direct+fill,0.0,1.0)),baseFactor.a);\n}";

export function createJagamohanaGL(gl,model,bitmaps){
  let program=null,disposed=false;
  const shaders=[],buffers=[],textures=[],vaos=[],draws=[];
  function dispose(){
    if(disposed)return;disposed=true;
    for(const v of vaos)gl.deleteVertexArray(v);
    for(const b of buffers)gl.deleteBuffer(b);
    for(const t of textures)gl.deleteTexture(t);
    for(const s of shaders)gl.deleteShader(s);
    if(program)gl.deleteProgram(program);
  }
  const need=(ok,s)=>{if(!ok)throw Error('Jagamohana renderer: '+s)};
  const checked=where=>need(gl.getError()===gl.NO_ERROR,where);
  function shader(type,source){
    const s=gl.createShader(type);need(s,'shader creation');shaders.push(s);
    gl.shaderSource(s,source);gl.compileShader(s);need(gl.getShaderParameter(s,gl.COMPILE_STATUS),gl.getShaderInfoLog(s)||'shader compile');
    return s;
  }
  function upload(target,values){
    const buffer=gl.createBuffer();need(buffer,'buffer creation');buffers.push(buffer);
    gl.bindBuffer(target,buffer);gl.bufferData(target,values,gl.STATIC_DRAW);
    need(gl.getBufferParameter(target,gl.BUFFER_SIZE)===values.byteLength,'buffer length readback');
    // Exact GPU byte readback before drawing the private study. No index conversion.
    const actual=new Uint8Array(values.byteLength),expected=new Uint8Array(values.buffer,values.byteOffset,values.byteLength);
    gl.getBufferSubData(target,0,actual);
    need(actual.every((v,i)=>v===expected[i]),'GPU buffer byte readback');
    checked('buffer upload/readback');return buffer;
  }
  try{
    need(model.primitives.length===47&&model.images.length===12&&bitmaps.length===12,'exact model inventory');
    need(gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS)>=3,'three texture units');
    program=gl.createProgram();need(program,'program creation');
    gl.attachShader(program,shader(gl.VERTEX_SHADER,vert));gl.attachShader(program,shader(gl.FRAGMENT_SHADER,frag));
    gl.linkProgram(program);need(gl.getProgramParameter(program,gl.LINK_STATUS),gl.getProgramInfoLog(program)||'program link');
    gl.useProgram(program);
    const u={};
    for(const k of ['vp','eye','baseMap','normalMap','ormMap','textured','studyLighting','baseFactor','metalFactor','roughFactor']){
      u[k]=gl.getUniformLocation(program,k);need(u[k]!==null,'uniform '+k);
    }
    gl.uniform1i(u.baseMap,0);gl.uniform1i(u.normalMap,1);gl.uniform1i(u.ormMap,2);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL,gl.NONE);
    for(let i=0;i<12;i++){
      const bitmap=bitmaps[i],source=model.images[i];need(bitmap.width===512&&bitmap.height===512,'embedded image dimensions');
      const tex=gl.createTexture();need(tex,'texture creation');textures.push(tex);
      gl.bindTexture(gl.TEXTURE_2D,tex);
      gl.texImage2D(gl.TEXTURE_2D,0,source.srgb?gl.SRGB8_ALPHA8:gl.RGBA8,gl.RGBA,gl.UNSIGNED_BYTE,bitmap);
      const s=model.sampler;
      for(const [p,v] of [[gl.TEXTURE_MAG_FILTER,s.magFilter],[gl.TEXTURE_MIN_FILTER,s.minFilter],[gl.TEXTURE_WRAP_S,s.wrapS],[gl.TEXTURE_WRAP_T,s.wrapT]]){
        gl.texParameteri(gl.TEXTURE_2D,p,v);need(gl.getTexParameter(gl.TEXTURE_2D,p)===v,'sampler readback');
      }
      gl.generateMipmap(gl.TEXTURE_2D);checked('original texture upload '+i);
    }
    for(const p of model.primitives){
      const vao=gl.createVertexArray();need(vao,'vertex array creation');vaos.push(vao);gl.bindVertexArray(vao);
      for(const [at,values,dim] of [[0,p.positions,3],[1,p.normals,3],[2,p.uvs,2]]){
        upload(gl.ARRAY_BUFFER,values);gl.enableVertexAttribArray(at);gl.vertexAttribPointer(at,dim,gl.FLOAT,false,0,0);
      }
      upload(gl.ELEMENT_ARRAY_BUFFER,p.indices);
      draws.push({vao,count:p.indices.length,material:model.materials[p.material]});
    }
    gl.bindVertexArray(null);gl.enable(gl.DEPTH_TEST);gl.enable(gl.CULL_FACE);gl.cullFace(gl.BACK);gl.frontFace(gl.CCW);
    gl.clearColor(.075,.065,.052,1);checked('renderer initialized');
    function draw(vp,eye,width,height){
      need(!disposed,'draw after disposal');
      gl.viewport(0,0,width,height);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.useProgram(program);
      gl.uniformMatrix4fv(u.vp,false,vp);gl.uniform3fv(u.eye,eye);gl.uniform1i(u.studyLighting,1);
      for(const p of draws){
        const m=p.material;
        gl.uniform1i(u.textured,m.textured?1:0);gl.uniform4fv(u.baseFactor,m.baseFactor);
        gl.uniform1f(u.metalFactor,m.metal);gl.uniform1f(u.roughFactor,m.rough);
        const slots=m.textured?[m.base,m.normal,m.orm]:[0,1,2]; // iron branch samples no texture
        for(let i=0;i<3;i++){gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,textures[slots[i]]);}
        gl.bindVertexArray(p.vao);gl.drawElements(gl.TRIANGLES,p.count,gl.UNSIGNED_INT,0);
      }
      gl.bindVertexArray(null);checked('exact indexed scene frame');
    }
    return {draw,dispose};
  }catch(error){dispose();throw error;}
}
