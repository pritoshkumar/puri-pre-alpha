// Material textures on the GPU. All materials live in two pairs of array textures, one for large and one for small images,
// so that a whole quarter is one draw call:
//   colour  sRGB albedo, coverage in alpha
//   relief  slope along +u and +v (128 = none), occlusion, roughness; for the sea foam (froth.js) instead of occlusion
// Metalness is one number per material. The creases and patterns of clothes are a stack of their own, see cloth.js.

import { MATERIALS, generateTextures } from '../materials/index.js';
import { PILOT_MATERIALS } from '../materials/pilot.js';
import { generateMacro } from '../materials/shading.js';
import { MATERIAL_KEYS } from '../shared/material_keys.js';
import { LAYERS } from '../stream/pack.js';
import { CLOTH_LAYERS } from './cloth.js';
import { makeFroth } from './froth.js';
import { LAYER_COUNT, LAYER_VECTORS } from './shaders.js';
import { UNITS, createTexture, mipLevels } from './gl.js';
import { GRIME } from './weather.js';

/** Clear lacquer over the colour. Modelled. */
const LACQUER = { car_paint: 1 };
/** Mean square slope of the ripples on water along any one direction: that of its image, laid over itself as the shader does. */
export const CHOP = Object.freeze({ water_sea: 0.0081, water_tank: 0.00018 });
/** Share of the light that passes through leaves and cloth. Modelled. */
const THROUGH = { leaf: 0.6, frond: 0.45, fabric: 0.22, cotton: 0.12 };
/** The same number for the shaders, negative for panes: how much they cover. */
const passing = (key) => (MATERIAL_KEYS[key].coverage ? -MATERIAL_KEYS[key].coverage : THROUGH[key] ?? 0);

/** Where the images of a material are. @type {Map<string, {key: string, layer: number, big: boolean, slice: number}>} */
export const SLOTS = new Map();
const used = { big: 0, small: 0 };
for (const { key, layer } of LAYERS.values()) {
  if (!MATERIALS[key]) continue; // signs have an atlas of their own
  const array = MATERIALS[key].size >= 1024 ? 'big' : 'small';
  SLOTS.set(key, Object.freeze({ key, layer, big: array === 'big', slice: used[array]++ }));
}

/** The same for the materials of the pilot, whose slices follow behind all others. @type {typeof SLOTS} */
export const PILOT_SLOTS = new Map();
const more = { ...used };
const COCONUT_SLOTS = new Map();
for (const [key, { size }] of Object.entries(PILOT_MATERIALS)) {
  if(key.startsWith('pilot_coconut_')||key.startsWith('pilot_banyan_')||key.startsWith('pilot_pump_'))continue;
  const array = size >= 1024 ? 'big' : 'small';
  PILOT_SLOTS.set(key, Object.freeze({ key, layer: LAYERS.get(key).layer, big: array === 'big', slice: more[array]++ }));
}
const withCoconut = {...more};
for(const [key,{size}] of Object.entries(PILOT_MATERIALS)){
  if(!key.startsWith('pilot_coconut_'))continue;
  const array=size>=1024?'big':'small';
  COCONUT_SLOTS.set(key,Object.freeze({key,layer:LAYERS.get(key).layer,big:array==='big',slice:withCoconut[array]++}));
}
const BANYAN_SLOTS=new Map(),withBanyan={...withCoconut};
for(const [key,{size}] of Object.entries(PILOT_MATERIALS)){
 if(!key.startsWith('pilot_banyan_'))continue;
 const array=size>=1024?'big':'small';
 BANYAN_SLOTS.set(key,Object.freeze({key,layer:LAYERS.get(key).layer,big:array==='big',slice:withBanyan[array]++}));
}
const PUMP_SLOTS=new Map(),withPump={...withBanyan};
for(const [key,{size}] of Object.entries(PILOT_MATERIALS)){
 if(!key.startsWith('pilot_pump_'))continue;
 const array=size>=1024?'big':'small';
 PUMP_SLOTS.set(key,Object.freeze({key,layer:LAYERS.get(key).layer,big:array==='big',slice:withPump[array]++}));
}
const slotOf = (key) => SLOTS.get(key) ?? PILOT_SLOTS.get(key) ?? COCONUT_SLOTS.get(key) ?? BANYAN_SLOTS.get(key) ?? PUMP_SLOTS.get(key);

/** The numbers that belong to the textures, as uniform vectors: see u_layers in shaders.js. */
export function materialTable() {
  const table = new Float32Array(LAYER_COUNT * LAYER_VECTORS * 4);
  for (const { key, layer, big, slice } of SLOTS.values()) {
    const m = MATERIALS[key];
    table.set(
      [
        1 / m.repeat[0], 1 / m.repeat[1], m.normalScale, (m.detile ? 1 : 0) + (GRIME[key] ?? 0) / 4.001,
        m.macro.strength, m.macro.warm, m.dust, (m.metalness[0] + m.metalness[1]) / 2,
        slice, big ? 1 : 0, LACQUER[key] ?? CHOP[key] ?? 0, passing(key),
      ],
      layer * LAYER_VECTORS * 4,
    );
  }
  for (const { key, layer, big, slice } of [...PILOT_SLOTS.values(),...COCONUT_SLOTS.values(),...BANYAN_SLOTS.values(),...PUMP_SLOTS.values()]) {
    const m = PILOT_MATERIALS[key];
    table.set([1 / m.repeat[0], 1 / m.repeat[1], m.normalScale, m.detile + m.grime / 4.001, m.macro.strength, m.macro.warm, m.dust, (m.metalness[0]+m.metalness[1])/2, slice, big ? 1 : 0, 0, m.transmit??0], layer * LAYER_VECTORS * 4);
  }
  return table;
}

/** Make the two images of a material. Takes up to a second: call it in a worker. */
export function makeMaps(key, size) {
  const { albedo, normal, orm } = generateTextures(key, size);
  const froth = key === 'water_sea' ? makeFroth(size) : null;
  const relief = new Uint8Array(size * size * 4);
  for (let i = 0; i < relief.length; i += 4) {
    relief[i] = normal[i];
    relief[i + 1] = normal[i + 1];
    relief[i + 2] = froth ? froth[i >> 2] : orm[i];
    relief[i + 3] = orm[i + 1];
  }
  return { color: new Uint8Array(albedo.buffer), relief };
}

export class MaterialTextures {
  /**
   * @param {WebGL2RenderingContext} gl
   * @param {{big?: number, small?: number, anisotropy?: number}} [sizes] pixels per side
   * @param {boolean} [pilot] with room for the materials of the surface pilot
   */
  constructor(gl, { big = 1024, small = 512, anisotropy = 8 } = {}, pilot = false, coconut = false, banyan = false,pump=false) {
    const slices = pilot ? (pump?withPump:banyan?withBanyan:coconut?withCoconut:more) : used;
    this.pumpEnabled=pilot&&pump;
    this.banyanEnabled=pilot&&banyan;this.banyanMips=null;
    this.gl = gl;
    this.sizes = { big, small };
    this.missing = new Set([...SLOTS.keys(), ...(pilot ? PILOT_SLOTS.keys() : []), ...(pilot&&coconut?COCONUT_SLOTS.keys():[]),...(this.banyanEnabled?BANYAN_SLOTS.keys():[]),...(this.pumpEnabled?PUMP_SLOTS.keys():[]), 'cloth']);
    const make = (size, layers, format) => createTexture(gl, {
      format, width: size, height: size, layers, levels: mipLevels(size), min: gl.LINEAR_MIPMAP_LINEAR, wrap: gl.REPEAT, anisotropy,
    });
    this.arrays = {
      u_colorBig: make(big, slices.big, gl.SRGB8_ALPHA8),
      u_reliefBig: make(big, slices.big, gl.RGBA8),
      u_colorSmall: make(small, slices.small, gl.SRGB8_ALPHA8),
      u_reliefSmall: make(small, slices.small, gl.RGBA8),
      u_cloth: make(small, CLOTH_LAYERS, gl.RGBA8),
    };
    this.macro = createTexture(gl, { format: gl.RGBA8, width: 256, height: 256, levels: mipLevels(256), min: gl.LINEAR_MIPMAP_LINEAR, wrap: gl.REPEAT });
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 256, 256, gl.RGBA, gl.UNSIGNED_BYTE, generateMacro(256));
    gl.generateMipmap(gl.TEXTURE_2D);
  }

  sizeOf(key) {
    return this.sizes[slotOf(key).big ? 'big' : 'small'];
  }

  /** @param {{color: Uint8Array, relief: Uint8Array}} maps from makeMaps() in the size of sizeOf() */
  set(key, { color, relief }) {
    const { gl } = this;
    const { big, slice } = slotOf(key);
    const size = this.sizeOf(key);
    gl.activeTexture(gl.TEXTURE0 + UNITS.u_source);
    for (const [array, data] of [['u_color', color], ['u_relief', relief]]) {
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.arrays[`${array}${big ? 'Big' : 'Small'}`]);
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, slice, size, size, 1, gl.RGBA, gl.UNSIGNED_BYTE, data);
    }
    this.missing.delete(key);
  }

  /** @param {Uint8Array} data from makeCloth() in the size `sizes.small` */
  setCloth(data) {
    const { gl } = this;
    const { small } = this.sizes;
    gl.activeTexture(gl.TEXTURE0 + UNITS.u_source);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.arrays.u_cloth);
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, 0, small, small, CLOTH_LAYERS, gl.RGBA, gl.UNSIGNED_BYTE, data);
    this.missing.delete('cloth');
  }

  // Reapply only the authenticated leaf slice after every stock generateMipmap.
  installBanyanMips(levels){
    if(!this.banyanEnabled||this.sizes.big!==1024||levels.length!==11||levels.some((m,i)=>m.size!==(1024>>i)||m.color.length!==m.size*m.size*4||m.relief.length!==m.color.length))throw Error('Banyan mip chain shape');
    this.banyanMips=levels;
  }
  applyBanyanMips(){
    if(!this.banyanMips)return;
    const {gl}=this,{slice}=BANYAN_SLOTS.get('pilot_banyan_v2_leaf');
    if(gl.isContextLost?.()||gl.getError()!==gl.NO_ERROR)throw Error('Banyan mip driver error');
    for(const [array,key] of [['u_colorBig','color'],['u_reliefBig','relief']]){
      gl.bindTexture(gl.TEXTURE_2D_ARRAY,this.arrays[array]);
      this.banyanMips.forEach((m,i)=>{gl.texSubImage3D(gl.TEXTURE_2D_ARRAY,i,0,0,slice,m.size,m.size,1,gl.RGBA,gl.UNSIGNED_BYTE,m[key]);if(gl.getError()!==gl.NO_ERROR)throw Error('Banyan explicit mip upload');});
    }
  }
  /** Smaller versions for the distance; once, after the last set(). */
  finish() {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0 + UNITS.u_source);
    for (const texture of Object.values(this.arrays)) {
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture);
      gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    }
    this.applyBanyanMips();
    if(this.pumpEnabled&&(gl.isContextLost?.()||gl.getError()!==gl.NO_ERROR))throw Error('Pump final mip driver error');
  }

  bind() {
    const { gl } = this;
    for (const [sampler, texture] of Object.entries(this.arrays)) {
      gl.activeTexture(gl.TEXTURE0 + UNITS[sampler]);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture);
    }
    gl.activeTexture(gl.TEXTURE0 + UNITS.uMacroMap);
    gl.bindTexture(gl.TEXTURE_2D, this.macro);
  }
}
