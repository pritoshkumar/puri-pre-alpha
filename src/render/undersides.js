// The dark under vehicles. The eye sees the ground there but not what hangs over it, so the occlusion pass, which knows nothing but
// the depth buffer, leaves it far too bright. Here an underside is a plain rectangle, and the share of the light from above that it
// takes away is known exactly (form factor of a parallel rectangle). One draw call for all, into the picture of the occlusion pass,
// which keeps the darker of both.

/** Vehicles per frame; two vectors each, and every WebGL 2 driver has 256 of them for a vertex shader. */
export const MOST_UNDER = 96;
const REACH = 45; // metres from the eye
const FADES = 30; // from here on it gets weaker, so that nobody sees it begin

/**
 * Half width, rear end, front end, height above the ground, all in metres, and how much of this rectangle is closed. Read off the
 * models; tests/render/undersides.test.mjs compares them. A bicycle has no underside worth mentioning.
 * @type {Record<string, [number, number, number, number, number]>}
 */
export const UNDERSIDES = Object.freeze({
  auto_rickshaw: [0.58, -1.27, 0.85, 0.3, 0.92],
  battery_rickshaw: [0.42, -1.27, 1.05, 0.3, 0.88],
  cycle_rickshaw: [0.5, -1.1, 0.0, 0.52, 0.85],
  motorcycle: [0.15, -0.9, 0.38, 0.32, 0.8],
  scooter: [0.16, -0.8, 0.5, 0.2, 0.85],
  hatchback: [0.7, -1.68, 1.68, 0.23, 0.96],
  saloon: [0.78, -1.86, 1.86, 0.22, 0.96],
  jeep: [0.78, -1.82, 1.82, 0.42, 0.95],
  minibus: [0.87, -2.5, 2.5, 0.36, 0.96],
  goods_carrier: [0.67, -1.8, 1.75, 0.44, 0.93],
  hand_cart: [0.5, -0.58, 1.36, 0.66, 0.9],
});

export class Undersides {
  constructor() {
    /** Per vehicle: middle on the ground, relative to the eye, and yaw; half width, half length, height, closed share. */
    this.data = new Float32Array(8 * MOST_UNDER);
    this.count = 0;
    this.eye = [0, 0, 0];
  }

  /** @param {number[]} eye */
  begin(eye) {
    this.count = 0;
    this.eye = eye;
  }

  /** @param {string} type @param {number} y height of the ground @param {number} distance from the eye, metres */
  add(type, x, y, z, yaw, distance) {
    const shape = UNDERSIDES[type];
    if (!shape || distance >= REACH || this.count === MOST_UNDER) return;
    const [half, rear, front, height, closed] = shape;
    const middle = (rear + front) / 2;
    const { data, eye } = this;
    const at = 8 * this.count++;
    data[at] = x + Math.sin(yaw) * middle - eye[0];
    data[at + 1] = y - eye[1];
    data[at + 2] = z + Math.cos(yaw) * middle - eye[2];
    data[at + 3] = yaw;
    data[at + 4] = half;
    data[at + 5] = (front - rear) / 2;
    data[at + 6] = height;
    data[at + 7] = closed * Math.min(1, (REACH - distance) / (REACH - FADES));
  }

  /** Into the framebuffer that is bound, without a depth test. Leaves the state as it was. */
  draw(gl, at) {
    if (!this.count) return;
    gl.uniform4fv(at.u_under, this.data);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.FRONT); // the far side of every box, which is there also when the eye is inside
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.MIN);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, this.count);
    gl.blendEquation(gl.FUNC_ADD);
    gl.disable(gl.BLEND);
    gl.cullFace(gl.BACK);
  }
}

/** Expects the frame block. */
export const UNDER_VERTEX = `
uniform vec4 u_under[${2 * MOST_UNDER}]; // see Undersides
out vec4 v_place; // the same at every corner; "flat" would make browsers on Windows add a geometry shader
out vec4 v_floor;

void main() {
  v_place = u_under[2 * gl_InstanceID];
  v_floor = u_under[2 * gl_InstanceID + 1];
  // A box out of the numbers of its 36 corners, as far around the vehicle as its shade can be noticed.
  int face = gl_VertexID / 6;
  int k = gl_VertexID - 6 * face;
  int corner = k < 3 ? k : 6 - k;
  float s = face < 3 ? 1.0 : -1.0;
  float u = corner == 1 || corner == 3 ? s : -s;
  float v = corner > 1 ? 1.0 : -1.0;
  int axis = face < 3 ? face : face - 3;
  vec3 c = axis == 0 ? vec3(s, u, v) : axis == 1 ? vec3(v, s, u) : vec3(u, v, s);
  vec3 at = vec3(c.x * (v_floor.x + 2.5 * v_floor.z), c.y > 0.0 ? v_floor.z : -0.2, c.z * (v_floor.y + 2.5 * v_floor.z));
  float sy = sin(v_place.w);
  float cy = cos(v_place.w);
  gl_Position = u_viewProj * vec4(v_place.xyz + vec3(cy * at.x + sy * at.z, at.y, cy * at.z - sy * at.x), 1.0);
}
`;

/** Expects the frame block and pointAt() of shaders.js. */
export const UNDER_FRAGMENT = `
in vec4 v_place;
in vec4 v_floor;
layout(location = 0) out vec4 o_color;

// Share of the light from above that a rectangle takes from a point under one of its corners; x and y: its sides, measured in its height.
float underCorner(float x, float y) {
  float a = inversesqrt(1.0 + x * x);
  float b = inversesqrt(1.0 + y * y);
  return (x * a * atan(y * a) + y * b * atan(x * b)) / 6.28318530718;
}

void main() {
  vec3 p = mat3(u_camera) * pointAt(gl_FragCoord.xy / vec2(textureSize(u_depth, 0))) - v_place.xyz;
  float sy = sin(v_place.w);
  float cy = cos(v_place.w);
  vec2 q = vec2(cy * p.x - sy * p.z, sy * p.x + cy * p.z);
  float over = v_floor.z - p.y;
  float hidden = 0.0;
  if (over > 0.02 && p.y > -0.2) {
    vec2 a = (v_floor.xy + q) / over;
    vec2 b = (v_floor.xy - q) / over;
    hidden = underCorner(a.x, a.y) + underCorner(b.x, a.y) + underCorner(a.x, b.y) + underCorner(b.x, b.y);
  }
  o_color = vec4(1.0 - v_floor.w * clamp(hidden, 0.0, 1.0), 0.0, 0.0, 1.0);
}
`;
