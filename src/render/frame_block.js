// The uniform block that every shader shares: camera, daylight, shadow cascades. It contains nothing but vec4 and mat4, so
// the std140 layout has no padding rules that one could get wrong.

export const CASCADES = 3;

/** [name, type, array length or 0, meaning] */
const FIELDS = [
  ['u_viewProj', 'mat4', 0, 'eye-relative position -> clip space'],
  ['u_camera', 'mat4', 0, 'camera axes -> world axes (rotation only)'],
  ['u_cascades', 'mat4', CASCADES, 'eye-relative position -> shadow map, -1..1'],
  ['u_cascadeInfo', 'vec4', CASCADES, 'x: view depth where it ends, y: texel in metres'],
  ['u_eye', 'vec4', 0, 'xyz: world position of the eye, w: seconds'],
  ['u_sunDir', 'vec4', 0, 'xyz: towards the sun'],
  ['u_sunLight', 'vec4', 0, 'rgb: irradiance times exposure'],
  ['u_harmonics', 'vec4', 9, 'rgb: light from sky and ground times exposure, see harmonicTerms()'],
  ['u_wallLight', 'vec4', 0, 'rgb: radiance of the houses around that take the place of the sky, times exposure'],
  ['u_skyAxis', 'vec4', 0, 'xy: horizontal unit vector towards the sun, z: exposure, w: cloud cover 0..1'],
  ['u_haze', 'vec4', 0, 'rgb: extinction of the air per metre'],
  ['u_town', 'vec4', 0, 'xy: position of the eye in the town map in metres, z: 1 / its size, w: distance where it ends'],
  ['u_cover', 'vec4', 0, 'xy: position of the eye in the map of covers in metres, z: 1 / its size, w: height of the feet it was made for'],
  ['u_screen', 'vec4', 0, 'xy: size in pixels, zw: its inverse'],
  ['u_lens', 'vec4', 0, 'xy: projection scale, z: near distance, w: far distance, 0 for reversed depth'],
  ['u_tone', 'vec4', 0, 'tone curve: exponent, shoulder, gain, strength of colours'],
];

const SIZE = { vec4: 4, mat4: 16 };

/** Name -> {offset in floats, length in floats}. */
export const FRAME_LAYOUT = new Map();
let floats = 0;
for (const [name, type, count] of FIELDS) {
  const length = SIZE[type] * (count || 1);
  FRAME_LAYOUT.set(name, { offset: floats, length, step: SIZE[type] });
  floats += length;
}
export const FRAME_FLOATS = floats;

export const FRAME_GLSL = `layout(std140) uniform Frame {
${FIELDS.map(([name, type, count, meaning]) => `  ${type} ${name}${count ? `[${count}]` : ''}; // ${meaning}`).join('\n')}
};`;

/** CPU copy of the block. */
export class FrameData {
  constructor() {
    this.array = new Float32Array(FRAME_FLOATS);
  }

  /** @param {string} name @param {ArrayLike<number>} values may be shorter than the field @param {number} [index] array element */
  set(name, values, index = 0) {
    const field = FRAME_LAYOUT.get(name);
    if (!field) throw new Error(`Frame block has no field "${name}"`);
    const at = index * field.step;
    if (at + values.length > field.length) throw new Error(`Too many values for "${name}"`);
    for (let i = 0; i < values.length; i++) this.array[field.offset + at + i] = values[i];
  }
}
