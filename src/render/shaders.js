// All shader sources (GLSL ES 3.00). One lighting model for everything, so streets, people and vehicles stand in the same
// daylight. Positions are relative to the eye throughout; see math.js.
//
// tests/render/glsl.test.mjs parses, type-checks and executes these sources on the CPU.

import { Surf } from '../coast/surf.js';
import { surfGlsl } from '../coast/surf_glsl.js';
import { GLSL as MATERIAL_GLSL } from '../materials/shading.js';
import { MATERIAL_KEYS } from '../shared/material_keys.js';
import { COLOURS_GLSL, SWATCH, SWATCHES } from '../signage/swatches.js';
import { LAYERS } from '../stream/pack.js';
import { SKY_HEIGHT, SKY_WIDTH } from './atmosphere.js';
import { CLOTH_FRAGMENT, CLOTH_VERTEX } from './cloth.js';
import { CANOPY_FRAGMENT, COVER_FRAGMENT, COVER_GLSL } from './cover.js';
import { CASCADES, FRAME_GLSL } from './frame_block.js';
import { UNDER_FRAGMENT, UNDER_VERTEX } from './undersides.js';
import { WEATHER_GLSL } from './weather.js';

/** The one sea of the simulation: the shaders carry its constants, its tables go into a texture. */
export const SURF = new Surf();

/** Beyond this many metres corners and gaps are too small in the picture for their darkness to be worked out. */
export const CORNERS = 160;

export const LAYER_COUNT = LAYERS.size;
/** Per material layer, three vec4: see materialTable() in textures.js. */
export const LAYER_VECTORS = 3;

const HEADER = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler2DArray;
precision highp sampler2DShadow;
`;

const program = (defines, body) => `${HEADER}${defines.map((d) => `#define ${d} 1\n`).join('')}${FRAME_GLSL}\n${body}`;

// --- shared pieces ---------------------------------------------------------------------------------------------------

const DITHER = `
// Interleaved gradient noise, 0..1 (J. Jimenez, Next Generation Post Processing in Call of Duty, SIGGRAPH 2014).
float ditherAt(vec2 pixel) {
  return fract(52.9829189 * fract(dot(pixel, vec2(0.06711056, 0.00583715))));
}
`;

// Pieces that take over from each other: a coming one (0..1) shows where the pattern is below its level, a going one (-1..0)
// elsewhere. Repeated things work their level out from their distance. Everything else is drawn without a discard, so that
// the depth test can throw hidden pixels away early.
const FADE = `
#ifdef REPEATED
in float v_fade;
#define FADE_LEVEL v_fade
#define FADES 1
#else
#ifdef FADING
uniform float u_fade;
#define FADE_LEVEL u_fade
#define FADES 1
#endif
#endif
#ifdef FADES
bool fadedOut() {
  float d = ditherAt(gl_FragCoord.xy);
  return FADE_LEVEL >= 0.0 ? d >= FADE_LEVEL : d < 1.0 + FADE_LEVEL;
}
#endif
`;

const SKY = `
uniform sampler2D u_skyTable;
const float PI = 3.14159265359;

vec2 skyCoord(vec3 d) {
  float level = max(length(d.xz), 1e-5);
  float azimuth = acos(clamp(dot(d.xz, u_skyAxis.xy) / level, -1.0, 1.0)) / PI;
  float e = asin(clamp(d.y, -1.0, 1.0)) / (0.5 * PI);
  float row = 0.5 + 0.5 * sign(e) * sqrt(abs(e));
  return vec2((azimuth * ${(SKY_WIDTH - 1).toFixed(1)} + 0.5) / ${SKY_WIDTH.toFixed(1)}, row);
}
// Radiance times exposure. blur: mip level.
vec3 skyAt(vec3 d, float blur) {
  return textureLod(u_skyTable, skyCoord(d), blur).rgb * u_skyAxis.z;
}
`;

const TONE = `
// Response of the eye (Naka-Rushton): no channel clips hard, very bright light turns pale.
vec3 toneMap(vec3 c) {
  c = max(mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, u_tone.w), vec3(0.0));
  vec3 p = pow(c, vec3(u_tone.x));
  return min(u_tone.z * p / (p + u_tone.y), vec3(1.0));
}
`;

const LIGHT = `
uniform sampler2DShadow u_shadow; // the cascades side by side
uniform sampler2D u_ambient;
uniform sampler2D u_townMap; // sky seen from 1.5, 5 and 11 m above ground; height up to which the sun is hidden / 64 m

// Light from sky and surroundings / pi on a surface facing n.
vec3 ambientLight(vec3 n) {
  vec3 e = u_harmonics[0].rgb + u_harmonics[1].rgb * n.x + u_harmonics[2].rgb * n.y + u_harmonics[3].rgb * n.z
    + u_harmonics[4].rgb * (n.x * n.z) + u_harmonics[5].rgb * (n.z * n.y) + u_harmonics[6].rgb * (3.0 * n.y * n.y - 1.0)
    + u_harmonics[7].rgb * (n.x * n.y) + u_harmonics[8].rgb * (n.x * n.x - n.z * n.z);
  return max(e, vec3(0.0));
}

// Share of the sky that the houses around leave open (x), and sunlight past houses that are too far for the shadow map (y).
vec2 townAt(vec3 rel, vec3 n) {
  vec3 at = rel + n * 1.5; // one cell in front of a wall, not inside it
  vec4 t = textureLod(u_townMap, (at.xz + u_town.xy) * u_town.z, 0.0);
  float y = at.y + u_eye.y;
  float open = mix(t.r, t.g, clamp((y - 1.5) / 3.5, 0.0, 1.0));
  open = mix(open, t.b, clamp((y - 5.0) / 6.0, 0.0, 1.0));
  open = mix(open, 1.0, clamp((y - 11.0) / 14.0, 0.0, 1.0));
  // Where the map says 0 no far house hides the sun, however low the ground lies: beach and sea are below the streets.
  float lit = t.a > 0.004 ? smoothstep(-1.0, 1.0, y - t.a * 64.0) : 1.0;
  float beyond = smoothstep(0.85 * u_town.w, u_town.w, length(at.xz));
  return mix(vec2(open, lit), vec2(1.0), beyond);
}

// Three lookups side by side. There is one level only, so the derivatives do not matter; given as zero, the call may stand behind any
// condition (textureLod() may not: Direct3D would carry out both sides of every condition around it).
float shadowRow(vec3 weights, vec3 x, float y, float z) {
  const vec2 O = vec2(0.0);
  return weights.x * textureGrad(u_shadow, vec3(x.x, y, z), O, O) + weights.y * textureGrad(u_shadow, vec3(x.y, y, z), O, O)
    + weights.z * textureGrad(u_shadow, vec3(x.z, y, z), O, O);
}

// Tent filters from bilinear lookups (after Castano, "Shadow Mapping Summary", 2013): 5 x 5 from nine of them near the eye, 3 x 3
// from four farther away, where a pixel of the map is wider and thin shadows such as those of legs would be lost.
float shadowTent(vec3 p, float cascade) {
  float size = float(textureSize(u_shadow, 0).y);
  vec2 uv = clamp(p.xy * size, vec2(3.0), vec2(size - 3.0)); // never into the neighbouring cascade
  vec2 base = floor(uv + 0.5);
  vec2 s = uv + 0.5 - base;
  base = (base - 0.5) / size;
  if (cascade > 0.5) {
    vec2 w0 = 3.0 - 2.0 * s;
    vec2 w1 = 1.0 + 2.0 * s;
    vec2 low = base + ((2.0 - s) / w0 - 1.0) / size;
    vec2 high = base + (s / w1 + 1.0) / size;
    vec3 xs = (vec3(low.x, high.x, high.x) + cascade) / ${CASCADES.toFixed(1)};
    vec3 ws = vec3(w0.x, w1.x, 0.0);
    const vec2 O = vec2(0.0);
    return (w0.y * (ws.x * textureGrad(u_shadow, vec3(xs.x, low.y, p.z), O, O) + ws.y * textureGrad(u_shadow, vec3(xs.y, low.y, p.z), O, O))
      + w1.y * (ws.x * textureGrad(u_shadow, vec3(xs.x, high.y, p.z), O, O) + ws.y * textureGrad(u_shadow, vec3(xs.y, high.y, p.z), O, O))) / 16.0;
  }
  vec3 wu = vec3(4.0 - 3.0 * s.x, 7.0, 1.0 + 3.0 * s.x);
  vec3 wv = vec3(4.0 - 3.0 * s.y, 7.0, 1.0 + 3.0 * s.y);
  vec3 u = vec3((3.0 - 2.0 * s.x) / wu.x - 2.0, (3.0 + s.x) / wu.y, s.x / wu.z + 2.0) / size;
  vec3 v = vec3((3.0 - 2.0 * s.y) / wv.x - 2.0, (3.0 + s.y) / wv.y, s.y / wv.z + 2.0) / size;
  vec3 x = (base.x + u + cascade) / ${CASCADES.toFixed(1)};
  return (wv.x * shadowRow(wu, x, base.y + v.x, p.z) + wv.y * shadowRow(wu, x, base.y + v.y, p.z) + wv.z * shadowRow(wu, x, base.y + v.z, p.z)) / 144.0;
}

float cascadeShadow(int c, vec3 rel, vec3 n) {
  // Look up a little in front of the surface, more so where the light grazes it.
  float graze = 1.0 - clamp(dot(n, u_sunDir.xyz), 0.0, 1.0);
  vec3 at = rel + n * (u_cascadeInfo[c].y * (0.7 + 2.0 * graze));
  vec3 p = (u_cascades[c] * vec4(at, 1.0)).xyz * 0.5 + 0.5;
  return shadowTent(p, float(c));
}

// 1 in full sun, 0 in full shadow. n: true surface normal; far: what to use beyond the last cascade.
float sunShadow(vec3 rel, vec3 n, float depth, float far) {
  int last = ${CASCADES - 1};
  int c = last;
  for (int i = last; i >= 0; i--) if (depth < u_cascadeInfo[i].x) c = i;
  float end = u_cascadeInfo[c].x;
  if (depth >= end) return far;
  float next = smoothstep(0.9 * end, end, depth);
  float lit = cascadeShadow(c, rel, n);
  if (next > 0.0) lit = mix(lit, c < last ? cascadeShadow(c + 1, rel, n) : far, next);
  return lit;
}

${COVER_GLSL}
float distribution(float nh, float a) {
  float d = (nh * a * a - nh) * nh + 1.0;
  return a * a / (PI * d * d);
}
float visibility(float nv, float nl, float a) {
  return 0.5 / max(mix(2.0 * nl * nv, nl + nv, a), 1e-4);
}
vec3 fresnel(vec3 f0, float vh) {
  float k = pow(1.0 - vh, 5.0);
  return f0 + (vec3(1.0) - f0) * k;
}
// Environment reflection integrated over the lobe (analytic fit by B. Karis, Physically Based Shading on Mobile, 2014).
vec3 reflectance(vec3 f0, float rough, float nv) {
  vec4 r = rough * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04);
  float a = min(r.x * r.x, exp2(-9.28 * nv)) * r.x + r.y;
  vec2 ab = vec2(-1.04, 1.04) * a + r.zw;
  return f0 * ab.x + ab.y;
}

// What a surface mirrors: the sky above the roofs, the houses below their edge.
vec3 surroundings(vec3 d, float rough, float open) {
  // The town map knows only houses up to 60 m away and those not finely: a low skyline counts little by little, or its patches
  // would show on wide water.
  float edge = sqrt(max(1.0 - open, 0.0));
  edge *= smoothstep(0.06, 0.2, edge);
  float soft = min(0.08 + 0.5 * rough, edge) + 1e-3;
  float sky = smoothstep(edge - soft, edge + soft, d.y);
  return mix(u_wallLight.rgb, skyAt(d, rough * 5.0), sky);
}

struct Material {
  vec3 albedo;
  float rough;
  float metal;
  float occlusion; // of the surface structure itself
  float coat;      // clear lacquer
  float through;   // share of light passing through thin leaves and cloth
  float flesh;     // 1 for skin: light seeps round the edge into the shadow, red furthest, and less of it is mirrored
};

// rel: position relative to the eye; n: shading normal; flatNormal: true surface normal; open: baked ambient visibility.
vec3 shade(Material m, vec3 rel, vec3 n, vec3 flatNormal, float open) {
  float range = length(rel);
  vec3 v = -rel / max(range, 1e-4);
  vec3 l = u_sunDir.xyz;
  float nv = clamp(abs(dot(n, v)), 0.001, 1.0);
  float nl = dot(n, l);
  float a = max(m.rough * m.rough, 0.002);
  vec3 f0 = mix(vec3(0.04), m.albedo, m.metal);
  vec3 diffuse = m.albedo * (1.0 - m.metal);

  vec2 town = townAt(rel, flatNormal);
  float lit = 0.0;
  if (nl > -0.4 * m.flesh || m.through > 0.0) {
    lit = sunShadow(rel, dot(flatNormal, l) < 0.0 && m.flesh == 0.0 ? -flatNormal : flatNormal, 1.0 / gl_FragCoord.w, town.y);
  }
  vec3 color = vec3(0.0);
  // A leaf is wavy and dusty and hangs among others; as one flat card it would flash like a pane against the sun.
  bool leaf = m.through > 0.3;
  float mirror = leaf ? 0.3 : 1.0 - 0.45 * m.flesh;
  if (nl > 0.0) {
    vec3 h = normalize(l + v);
    float nh = clamp(dot(n, h), 0.0, 1.0);
    float vh = clamp(dot(v, h), 0.0, 1.0);
    vec3 f = fresnel(f0, vh);
    // Walls turned away from the sun must not catch light through their normal map.
    float faces = smoothstep(-0.02, 0.08, dot(flatNormal, l));
    vec3 direct = (vec3(1.0) - f) * diffuse / PI + f * (mirror * distribution(nh, a) * visibility(nv, nl, a));
    if (m.coat > 0.0) {
      float fc = m.coat * fresnel(vec3(0.04), vh).x;
      float nc = clamp(dot(flatNormal, h), 0.0, 1.0);
      direct = direct * (1.0 - fc) + fc * distribution(nc, 0.004) * visibility(nv, nl, 0.004);
    }
    color += direct * u_sunLight.rgb * (nl * lit * faces);
  }
  if (m.through > 0.0) {
    // Green keeps the blue of the light for itself: against the sun leaves are yellower.
    vec3 let = leaf ? vec3(1.15, 1.1, 0.45) : vec3(1.0);
    color += diffuse / PI * u_sunLight.rgb * let * (m.through * max(-nl, 0.0) * lit);
  }
  if (m.flesh > 0.0) {
    // What wrapped light has more than plain light has.
    const vec3 SEEPS = vec3(0.22, 0.09, 0.06);
    vec3 more = max((vec3(nl) + SEEPS) / (vec3(1.0) + SEEPS), vec3(0.0)) - vec3(max(nl, 0.0));
    color += diffuse / PI * u_sunLight.rgb * more * (m.flesh * lit);
  }

  // Leaves bring the shade of their crown along, rooms their dusk: the hollows that the screen shows in them would darken them twice.
  float near = mix(1.0, textureLod(u_ambient, gl_FragCoord.xy * u_screen.zw, 0.0).r, leaf ? 0.35 : 0.35 + 0.65 * smoothstep(0.1, 0.5, open));
  float ao = open * m.occlusion * near;
  // What awnings and trees leave. Whatever brings its own darkness has counted what is above it already. Their undersides are dark,
  // so hardly any light bounces off them.
  float left = 0.07 + 0.93 * min(underCovers(rel, flatNormal) / max(open, 0.05), 1.0);
  // Light bounces between bright surfaces, so their hollows are not as dark (Jimenez et al. 2016).
  vec3 bounced = max(vec3(ao), ((ao * (2.0404 * diffuse - 0.3324) - 4.7951 * diffuse + 0.6417) * ao + 2.7552 * diffuse + 0.6903) * ao);
  vec3 around = ambientLight(n);
  if (m.through > 0.0) around = mix(around, ambientLight(-n), 0.5 * m.through);
  // Where houses hide the sky they send some light themselves; deep between them even that gets less.
  around = around * town.x + u_wallLight.rgb * ((1.0 - town.x) * (0.3 + 0.7 * town.x));
  color += diffuse * around * bounced * left;
  ao *= left;

  vec3 r = reflect(-v, n);
  float blocked = clamp(pow(nv + ao, exp2(-16.0 * a - 1.0)) - 1.0 + ao, 0.0, 1.0);
  color += surroundings(r, m.rough, town.x) * reflectance(f0, m.rough, nv) * (blocked * mirror);
  if (m.coat > 0.0) color += surroundings(reflect(-v, flatNormal), 0.05, town.x) * (m.coat * reflectance(vec3(0.04), 0.05, nv).x * blocked);
  return color;
}

// What the air between the eye and the surface does to its colour.
vec3 throughAir(vec3 color, vec3 rel) {
  float range = length(rel);
  vec3 kept = exp(-u_haze.rgb * range);
  vec3 d = rel / max(range, 1e-4);
  return color * kept + skyAt(vec3(d.x, max(d.y, 0.004), d.z), 0.0) * (vec3(1.0) - kept);
}
`;

const TEXTURES = `
uniform sampler2DArray u_colorBig;
uniform sampler2DArray u_reliefBig;
uniform sampler2DArray u_colorSmall;
uniform sampler2DArray u_reliefSmall;
uniform sampler2D uMacroMap;
uniform vec4 u_layers[${LAYER_COUNT * LAYER_VECTORS}];

vec4 fetchColor(vec2 st, vec2 dx, vec2 dy, float slice, float big) {
  if (big > 0.5) return textureGrad(u_colorBig, vec3(st, slice), dx, dy);
  return textureGrad(u_colorSmall, vec3(st, slice), dx, dy);
}
vec4 fetchRelief(vec2 st, vec2 dx, vec2 dy, float slice, float big) {
  if (big > 0.5) return textureGrad(u_reliefBig, vec3(st, slice), dx, dy);
  return textureGrad(u_reliefSmall, vec3(st, slice), dx, dy);
}
`;

// Bends the normal by the slopes along +u and +v (r). The tangent frame comes from the screen derivatives of position and
// UV, so mirrored UVs are handled as well.
const RELIEF = `
vec3 bend(vec3 n, vec3 rel, vec2 uv, vec2 slopes) {
  vec3 px = dFdx(rel);
  vec3 py = dFdy(rel);
  vec2 ux = dFdx(uv);
  vec2 uy = dFdy(uv);
  vec3 a = cross(py, n);
  vec3 b = cross(n, px);
  float det = dot(px, a);
  if (abs(det) < 1e-14) return n;
  vec3 alongU = (a * ux.x + b * uy.x) / det;
  vec3 alongV = (a * ux.y + b * uy.y) / det;
  // Unit vectors: only the direction of the UV axes counts, stretched UVs do not exaggerate the relief.
  alongU /= max(length(alongU), 1e-6);
  alongV /= max(length(alongV), 1e-6);
  float up = sqrt(max(0.05, 1.0 - dot(slopes, slopes)));
  return normalize(n * up + alongU * slopes.x + alongV * slopes.y);
}
`;

// --- vertices ----------------------------------------------------------------------------------------------------------

/** A figure in the texture with all poses: one line, three texels per joint (the rows of its matrix), then its colours. */
export const POSE_JOINTS = 45;
export const POSE_COLOURS = 8;
export const POSE_WIDTH = POSE_JOINTS * 3 + POSE_COLOURS;

// Attribute locations, shared with gl.js. A repeated thing brings the three rows of its matrix; its translation is relative
// to u_origin. A posed figure is a repeated thing with a skeleton: instead of a colour it brings the number of its line in the
// texture of poses (red + 256 green) and how much of it is there (blue).
const GEOMETRY = `
uniform vec3 u_origin; // of the piece, relative to the eye
#ifdef SHADOW
uniform mat4 u_light;
#endif
layout(location = 0) in vec3 a_position;
layout(location = 1) in vec4 a_normal;
layout(location = 2) in vec2 a_meta;
layout(location = 3) in vec2 a_uv;
layout(location = 4) in vec4 a_tint;
#ifdef REPEATED
layout(location = 5) in vec4 a_rowX;
layout(location = 6) in vec4 a_rowY;
layout(location = 7) in vec4 a_rowZ;
layout(location = 8) in vec4 a_colour;
uniform vec4 u_range; // distances in metres: appears from x to y, disappears from z to w
out float v_fade;
#ifdef POSED
layout(location = 9) in vec4 a_joints;
layout(location = 10) in vec4 a_weights;
uniform sampler2D u_poses;
#else
uniform float u_sway; // 1 for plants, 0 for everything that stands still, -1 for vehicles: see shareOf()
#endif

float fadeAt(float d) {
  if (d < u_range.y) return clamp((d - u_range.x) / (u_range.y - u_range.x), 0.0, 1.0);
  return d > u_range.z ? -clamp((u_range.w - d) / (u_range.w - u_range.z), 0.0, 1.0) : 1.0;
}
// How much of this copy is there: by its distance, for figures and vehicles as the page says.
float shareOf() {
  float share = fadeAt(length(vec3(a_rowX.w, a_rowY.w, a_rowZ.w) + u_origin));
#ifdef POSED
  return share * a_colour.b;
#else
  if (u_sway >= 0.0) return share;
  float level = floor(a_colour.a * 255.0 + 0.5); // 128 to 255: coming, 127 to 0: going
  return level > 127.5 ? (level - 128.0) / 127.0 : -level / 127.0;
#endif
}
#endif

vec4 toClip(vec3 rel) {
#ifdef SHADOW
  return u_light * vec4(rel, 1.0);
#else
  return u_viewProj * vec4(rel, 1.0);
#endif
}
vec3 toLinear(vec3 c) {
  return pow(c, vec3(2.2));
}
`;

const SOLID_VERTEX = `${GEOMETRY}
#ifdef CLOTH
${CLOTH_VERTEX}
#endif
out vec3 v_rel;
out vec3 v_normal;
out vec2 v_uv;
out vec4 v_tint;
out float v_layer;
#ifdef SIGN
out float v_colours; // number of its colours, the same at every corner of a board
#endif

void main() {
  vec4 p = vec4(a_position, 1.0);
  vec3 n = a_normal.xyz;
  v_tint = vec4(toLinear(a_tint.rgb), a_tint.a);
#ifdef REPEATED
#ifdef POSED
  int line = int(a_colour.r * 255.0 + 0.5) + 256 * int(a_colour.g * 255.0 + 0.5);
  vec4 x = vec4(0.0);
  vec4 y = vec4(0.0);
  vec4 z = vec4(0.0);
  for (int k = 0; k < 4; k++) {
    float weight = a_weights[k];
    if (weight == 0.0) break; // the strongest come first
    int joint = 3 * int(a_joints[k] * 255.0 + 0.5);
    x += weight * texelFetch(u_poses, ivec2(joint, line), 0);
    y += weight * texelFetch(u_poses, ivec2(joint + 1, line), 0);
    z += weight * texelFetch(u_poses, ivec2(joint + 2, line), 0);
  }
  p = vec4(dot(x, p), dot(y, p), dot(z, p), 1.0);
  n = vec3(dot(x.xyz, n), dot(y.xyz, n), dot(z.xyz, n));
  v_tint.a *= a_colour.a; // indoors one has less of the sky
#ifdef CLOTH
  vec4 worn = texelFetch(u_poses, ivec2(${POSE_JOINTS * 3} + int(a_meta.y * 255.0 + 0.5), line), 0);
  v_tint.rgb *= worn.rgb;
  readWeave(worn.a);
#endif
#else
  // Plants move a little in the wind, more at the top. A modelled sea breeze.
  float slow = 0.0007 * p.y * p.y * sin(u_eye.w * 1.3 + a_tint.a * 0.4 + a_colour.a * 40.0);
  float quick = 0.0025 * p.y * sin(u_eye.w * 3.1 + p.x * 1.7 + p.z * 2.3);
  p.xz += max(u_sway, 0.0) * (slow + quick) * vec2(0.8, 0.6);
  if (a_meta.y < 0.5) v_tint.rgb *= toLinear(a_colour.rgb);
#endif
  p = vec4(dot(a_rowX, p), dot(a_rowY, p), dot(a_rowZ, p), 1.0);
  n = vec3(dot(a_rowX.xyz, n), dot(a_rowY.xyz, n), dot(a_rowZ.xyz, n));
  v_fade = shareOf();
#endif
  v_rel = p.xyz + u_origin;
  v_normal = n;
  v_uv = a_uv;
  v_layer = floor(a_meta.x * 255.0 + 0.5);
#ifdef SIGN
  v_colours = ${COLOURS_GLSL};
#endif
  gl_Position = toClip(v_rel);
}
`;

// --- fragments ---------------------------------------------------------------------------------------------------------

const SOLID_FRAGMENT = `${DITHER}${FADE}${SKY}${TONE}${LIGHT}
#ifdef SIGN
uniform sampler2D u_signs;
#else
${TEXTURES}${MATERIAL_GLSL}${RELIEF}
#ifdef POSED
${CLOTH_FRAGMENT}
#else
${WEATHER_GLSL}
#endif
#endif
in vec3 v_rel;
in vec3 v_normal;
in vec2 v_uv;
in vec4 v_tint;
in float v_layer;
#ifdef SIGN
in float v_colours;
#endif
layout(location = 0) out vec4 o_color;

void main() {
#ifdef FADES
  if (fadedOut()) discard;
#endif
  vec3 flatNormal = normalize(v_normal);
  if (!gl_FrontFacing) flatNormal = -flatNormal;
  // At the rim of a triangle values are extrapolated and can leave their range.
  vec4 tint = clamp(v_tint, 0.0, 1.0);
  vec3 n = flatNormal;
  float alpha = 1.0;
  Material m;
  m.metal = 0.0;
  m.coat = 0.0;
  m.through = 0.0;
  m.flesh = 0.0;
#ifdef SIGN
  // Faces with alpha 0 hold no colours but the shares of the letters (red) and of a second colour (green). The colours stand in
  // the upper corner of the sheet, and u says in which column.
  int colours = clamp(int(v_colours + 0.5), 0, ${SWATCHES.length - 1});
  vec4 face = texture(u_signs, vec2(v_uv.x - float(2 * colours), v_uv.y));
  ivec2 swatch = ivec2(${SWATCH} * colours + ${SWATCH / 2}, ${SWATCH / 2});
  vec3 board = texelFetch(u_signs, swatch, 0).rgb;
  board = mix(board, texelFetch(u_signs, swatch + ivec2(0, ${2 * SWATCH}), 0).rgb, face.g);
  board = mix(board, texelFetch(u_signs, swatch + ivec2(0, ${SWATCH}), 0).rgb, face.r);
  m.albedo = mix(board, face.rgb, face.a) * tint.rgb;
  m.rough = 0.45;
  m.occlusion = 1.0;
#else
  int layer = int(v_layer + 0.5) * ${LAYER_VECTORS};
  vec4 a = u_layers[layer];     // repeats per metre (xy), strength of the relief, 1: irregular (may be sampled twice) + grime / 4
  vec4 b = u_layers[layer + 1]; // large-scale tone, hue, dust, metal
  vec4 c = u_layers[layer + 2]; // slice, big array, lacquer, translucency or, below zero, how much a pane hides
  vec2 st = v_uv * a.xy;
  vec2 dx = dFdx(st);
  vec2 dy = dFdy(st);
  float t;
  vec4 offsets = detileOffsets(v_uv, t);
  vec4 color;
  vec4 relief;
  if (a.w > 0.5) {
    color = mix(fetchColor(st + offsets.xy, dx, dy, c.x, c.y), fetchColor(st + offsets.zw, dx, dy, c.x, c.y), t);
    relief = mix(fetchRelief(st + offsets.xy, dx, dy, c.x, c.y), fetchRelief(st + offsets.zw, dx, dy, c.x, c.y), t);
  } else {
    color = fetchColor(st, dx, dy, c.x, c.y);
    relief = fetchRelief(st, dx, dy, c.x, c.y);
  }
#ifdef CUTOUT
  // Averaging in the smaller mip levels thins foliage out; make up for it, then turn coverage into soft MSAA edges.
  vec2 texels = max(abs(dx), abs(dy)) * float(textureSize(u_colorBig, 0).x);
  float level = max(0.0, 0.5 * log2(max(dot(texels, texels), 1.0)));
  float cover = color.a * (1.0 + 0.22 * level);
  alpha = clamp((cover - 0.45) / max(fwidth(cover), 0.02) + 0.5, 0.0, 1.0);
  if (alpha < 0.05) discard;
  if (c.w < 0.0) alpha = clamp(-c.w + pow(max(1.0 - abs(dot(flatNormal, normalize(v_rel))), 0.0), 3.0), 0.0, 1.0); // a pane: the flatter one looks, the more it mirrors
#endif
  vec2 slopes = (relief.xy * 255.0 - 128.0) / 127.5 * a.z;
#ifdef POSED
  vec2 across = dFdx(v_uv);
  vec2 down = dFdy(v_uv);
  if (v_weave.x > 0.0) {
    vec3 creased = creases(v_uv, across, down);
    slopes += creased.xy;
    relief.b *= creased.z;
  }
  if (v_weave.y > 0.5) tint.rgb = patterned(tint.rgb, v_uv, across, down);
  m.flesh = layer == ${LAYERS.get('skin').layer * LAYER_VECTORS} ? 1.0 : 0.0;
#endif
  n = bend(flatNormal, v_rel, v_uv, slopes);
  m.albedo = macroTone(color.rgb * tint.rgb, v_uv, b.x, b.y, b.z, tint.a, clamp(flatNormal.y, 0.0, 1.0));
  m.rough = relief.a;
  m.coat = c.z;
#ifdef REPEATED
  m.coat *= 0.5; // sun and dust have dulled the paint of vehicles; a puddle, the same material on the ground, has kept its mirror
#endif
#ifndef POSED
  m.coat *= 1.0 - weather(m.albedo, m.rough, v_rel + u_eye.xyz, v_uv, flatNormal, fract(a.w) * 4.0, tint.a);
#endif
  m.occlusion = relief.b;
  m.metal = b.w;
  m.through = max(c.w, 0.0);
#endif
  // Normals that vary within a pixel would sparkle; blur the highlight instead (Tokuyoshi and Kaplanyan 2019).
  vec3 nx = dFdx(n);
  vec3 ny = dFdy(n);
  m.rough = sqrt(sqrt(clamp(m.rough * m.rough * m.rough * m.rough + min(0.5 * (dot(nx, nx) + dot(ny, ny)), 0.18), 0.0004, 1.0)));
  vec3 light = shade(m, v_rel, n, flatNormal, tint.a);
#ifdef CUTOUT
  if (c.w < 0.0) light /= alpha; // what the pane sends out does not grow less because it covers only a part
#endif
  o_color = vec4(toneMap(throughAir(light, v_rel)), alpha);
}
`;

const DEPTH_FRAGMENT = `${DITHER}${FADE}
#ifdef CUTOUT
uniform sampler2DArray u_colorBig;
uniform sampler2DArray u_colorSmall;
uniform vec4 u_layers[${LAYER_COUNT * LAYER_VECTORS}];
#endif
in vec3 v_rel;
in vec3 v_normal;
in vec2 v_uv;
in vec4 v_tint;
in float v_layer;

void main() {
#ifndef SHADOW
#ifdef FADES
  if (fadedOut()) discard;
#endif
#endif
#ifdef CUTOUT
  int layer = int(v_layer + 0.5) * ${LAYER_VECTORS};
  vec2 st = v_uv * u_layers[layer].xy;
  vec2 dx = dFdx(st);
  vec2 dy = dFdy(st);
  vec4 c = u_layers[layer + 2];
  if (c.w < 0.0) discard; // light goes through panes
  float cover = c.y > 0.5 ? textureGrad(u_colorBig, vec3(st, c.x), dx, dy).a : textureGrad(u_colorSmall, vec3(st, c.x), dx, dy).a;
  if (cover < 0.4) discard;
#endif
}
`;

const SEA_WAVES = surfGlsl(SURF);

// Vertices whose normal has no upward share belong to the sea near the beach: the normal is the direction inland and the UVs
// are the distance offshore and the place along the shore (coast/sea.js). They move. All other water has UVs in metres.
const WATER_VERTEX = `${GEOMETRY}${SEA_WAVES}
out vec3 v_rel;
out vec3 v_normal;
out vec2 v_uv;
out vec4 v_tint;
out float v_layer;
out vec4 v_shore; // metres offshore, metres along the shore, shift of the crests in periods; w: 1 where the sea moves

void main() {
  v_rel = a_position + u_origin;
  v_normal = a_normal.xyz;
  v_uv = a_uv;
  v_shore = vec4(0.0);
  if (a_normal.y < 0.5) {
    float shift = crestShift(a_uv.y);
    float y = seaHeight(a_uv.x, a_uv.y, u_eye.w, shift);
    // Rising seaward means that the normal leans inland.
    float slope = (seaHeight(a_uv.x + 0.4, a_uv.y, u_eye.w, shift) - y) / 0.4;
    v_rel.y += y - ${SURF.level.toFixed(1)};
    v_normal = normalize(vec3(slope * a_normal.x, 1.0, slope * a_normal.z));
    v_uv = a_position.xz + u_origin.xz + u_eye.xz;
    v_shore = vec4(a_uv, shift, 1.0);
  }
  v_tint = vec4(toLinear(a_tint.rgb), a_tint.a);
  v_layer = floor(a_meta.x * 255.0 + 0.5);
  gl_Position = toClip(v_rel);
}
`;

const linear = (hex) => [16, 8, 0].map((s) => (((hex >> s) & 255) / 255) ** 2.2);
const WET_SAND = `vec3(${linear(MATERIAL_KEYS.sand_wet.color).map((v) => v.toFixed(4)).join(', ')})`;

const DEPTH_READING = `
uniform highp sampler2D u_depth;
float distanceAt(vec2 uv) {
  float d = textureLod(u_depth, uv, 0.0).r;
  if (u_lens.w == 0.0) return u_lens.z / max(d, 1e-9);
  return 2.0 * u_lens.z * u_lens.w / (u_lens.w + u_lens.z - (2.0 * d - 1.0) * (u_lens.w - u_lens.z));
}
// Camera space: x right, y up, looking along -z.
vec3 pointAt(vec2 uv) {
  float d = distanceAt(uv);
  return vec3((uv * 2.0 - 1.0) / u_lens.xy * d, -d);
}
`;

// What stands around still water, upside down in it: rays that follow the picture drawn so far, in which only the water is missing.
const MIRROR = `
uniform sampler2D u_source; // that picture
uniform float u_mirror; // 1 when there is one, and u_depth reaches as far as it does

// toneMap() backwards.
vec3 lightOf(vec3 shown) {
  vec3 q = min(shown / u_tone.z, vec3(0.985));
  vec3 c = pow(u_tone.y * q / (1.0 - q), vec3(1.0 / u_tone.x));
  return max(mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, 1.0 / u_tone.w), vec3(0.0));
}

// from, ray: camera space with x and y scaled like the picture and z pointing away from the eye. rgb: what the ray meets; a: 1, or 0
// where nothing is in its way. On the screen it runs straight towards its vanishing point; at the share t of this way it is
// from.z / (1 - t) away.
vec4 metBy(vec3 from, vec3 ray) {
  if (ray.z < 0.02 || from.z > 500.0) return vec4(0.0);
  vec2 start = from.xy / from.z;
  vec2 way = ray.xy / ray.z - start;
  float growth = pow(700.0 / from.z, 1.0 / 12.0);
  float here = from.z;
  float before = here;
  float low = 0.0;
  for (int i = 0; i < 12; i++) {
    here *= growth;
    float t = 1.0 - from.z / here;
    vec2 uv = (start + way * t) * 0.5 + 0.5;
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) break;
    float there = distanceAt(uv);
    // It went behind what is seen there only on this last stretch; what it passed far behind says nothing.
    if (here > there && before < there * 1.04 + 0.6) {
      float high = t;
      for (int k = 0; k < 4; k++) {
        float middle = 0.5 * (low + high);
        if (from.z / (1.0 - middle) > distanceAt((start + way * middle) * 0.5 + 0.5)) high = middle;
        else low = middle;
      }
      return vec4(lightOf(textureLod(u_source, (start + way * high) * 0.5 + 0.5, 0.0).rgb), 1.0);
    }
    before = here;
    low = t;
  }
  return vec4(0.0);
}

// ray: mirrored direction in world axes; spread: root of the mean square slope of ripples too small to be seen one by one.
vec3 mirroredAround(vec3 rel, vec3 ray, float spread, float rough) {
  mat3 toCamera = transpose(mat3(u_camera));
  vec3 from = toCamera * rel;
  from = vec3(from.xy * u_lens.xy, -from.z);
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 3; i++) {
    float share = float(i) - 1.0;
    vec3 d = normalize(vec3(ray.x, abs(ray.y + share * 2.4 * spread) + 0.002, ray.z));
    vec3 turned = toCamera * d;
    vec4 met = metBy(from, vec3(turned.xy * u_lens.xy, -turned.z));
    sum += (0.4 - 0.1 * abs(share)) * mix(skyAt(d, rough * 5.0), met.rgb, met.a);
  }
  return sum;
}
`;

const WATER_FRAGMENT = `${DITHER}${FADE}${SKY}${TONE}${LIGHT}${TEXTURES}${SEA_WAVES}${DEPTH_READING}${MIRROR}
in vec3 v_rel;
in vec3 v_normal;
in vec2 v_uv;
in vec4 v_tint;
in float v_layer;
in vec4 v_shore;
layout(location = 0) out vec4 o_color;

void main() {
#ifdef FADES
  if (fadedOut()) discard;
#endif
  int layer = int(v_layer + 0.5) * ${LAYER_VECTORS};
  vec4 a = u_layers[layer];
  vec4 c = u_layers[layer + 2]; // slice, big array, mean square slope of the ripples
  float range = length(v_rel);
  // Two copies of the ripple map drift across each other; UVs are metres, x east and y south.
  vec2 st = v_uv * a.xy;
  vec2 dx = dFdx(st);
  vec2 dy = dFdy(st);
  float time = u_eye.w;
  vec4 r1 = fetchRelief(st + vec2(0.021, 0.034) * time, dx, dy, c.x, c.y);
  vec4 r2 = fetchRelief(st.yx * 1.37 - vec2(0.027, 0.012) * time, dx.yx * 1.37, dy.yx * 1.37, c.x, c.y);
  vec2 slopes = ((r1.xy + r2.yx) * 255.0 - 256.0) / 127.5 * (0.5 * a.z);
  // Far away many ripples share one pixel. What their slopes lose there comes back as the spread of a rough surface; gusts make
  // it larger in some places than in others.
  float calm = 1.0 / (1.0 + range * 0.02);
  vec3 up = normalize(v_normal);
  vec3 n = normalize(up + vec3(slopes.x, 0.0, slopes.y) * calm);
  float gust = texture(uMacroMap, v_uv / 190.0 + vec2(0.003, 0.002) * time).r;
  float lost = c.z * (1.15 - calm * calm) * (0.4 + 1.2 * gust) + 1e-6;
  float spread = sqrt(lost);
  float alpha = sqrt(2.0 * lost + 2.4e-5);
  float rough = sqrt(alpha);

  vec3 v = -v_rel / max(range, 1e-4);
  // At a low angle one sees only the sides of the waves that lean towards the eye: the mean of their slopes, each counted with
  // the area it shows. So a distant sea mirrors the sky well above the horizon and stands out from it.
  float low = max(dot(n, v), 0.0) / spread;
  float lean = spread / (low + 0.8 * exp(-low * (0.6 + 0.35 * low)));
  vec2 towards = v.xz / max(length(v.xz), 1e-3);
  vec3 seen = normalize(n + lean * vec3(towards.x, 0.0, towards.y));
  float nv = clamp(dot(seen, v), 0.02, 1.0);
  vec4 tint = clamp(v_tint, 0.0, 1.0);
  // Of the light that the water scatters back only about half gets out: the rest is thrown down again by the surface.
  vec3 body = 0.52 * fetchColor(st, dx, dy, c.x, c.y).rgb * tint.rgb;
  float foam = 0.0;
  float dense = 0.0;
  if (v_shore.w > 0.5) {
    vec2 surf = foamAt(v_shore.x, v_shore.y, time, v_shore.z, v_rel.y + u_eye.y);
    // The part of the lace (froth.js) above a threshold covers just this share of the water. Where a pixel is larger than its
    // holes only the share is left.
    float threshold = 1.1 - 1.2 * surf.x;
    float lace = smoothstep(threshold - 0.1, threshold + 0.1, r1.b);
    float pixel = max(length(dx), length(dy)) / a.x;
    dense = surf.x;
    foam = mix(lace, surf.x, smoothstep(0.15, 1.2, pixel));
    // Bubbles and sand below the surface make broken water pale; through shallow water one sees the bed.
    body = mix(body, vec3(0.16, 0.2, 0.155), 0.55 * smoothstep(0.0, 0.7, dense));
    body = mix(${WET_SAND}, body, 1.0 - exp(-2.2 * max(surf.y, 0.0)));
    // The thin top of a wave lets light through that comes from behind it.
    float thin = smoothstep(0.12, 0.6, v_rel.y + u_eye.y - ${SURF.level.toFixed(1)});
    body *= 1.0 + 2.5 * thin * pow(max(-dot(towards, u_sunDir.xz / max(length(u_sunDir.xz), 1e-3)), 0.0), 3.0);
  }
  vec2 town = townAt(v_rel, up);
  float lit = sunShadow(v_rel, up, 1.0 / gl_FragCoord.w, town.y);
  float nl = max(dot(n, u_sunDir.xyz), 0.0);
  float down = max(u_sunDir.y, 0.0);

  vec3 inside = body * (ambientLight(vec3(0.0, 1.0, 0.0)) * town.x + u_sunLight.rgb * (down * lit / PI));
  float f = 0.02 + 0.98 * pow(1.0 - nv, 5.0);
  vec3 r = reflect(-v, seen);
  // Tanks and ponds are so still that one knows the houses on the far bank again; the sea only takes on the colour of the sky.
  bool still = u_mirror > 0.5 && c.z < 0.001 && f > 0.03;
  vec3 mirrored = tint.a * (still ? mirroredAround(v_rel, r, spread, rough) : surroundings(vec3(r.x, abs(r.y) + 0.01, r.z), rough, town.x));
  vec3 h = normalize(u_sunDir.xyz + v);
  float glint = distribution(clamp(dot(n, h), 0.0, 1.0), alpha) * visibility(clamp(dot(n, v), 0.02, 1.0), max(nl, 0.02), alpha);
  vec3 color = mix(inside, mirrored, f) + u_sunLight.rgb * (glint * fresnel(vec3(0.02), max(dot(v, h), 0.0)).x * nl * lit);
  // Fresh foam is thick and white, what is left of it later thin and grey.
  vec3 froth = vec3(mix(0.45, 0.8, dense)) * (ambientLight(n) * town.x + u_sunLight.rgb * (nl * lit / PI));
  o_color = vec4(toneMap(throughAir(mix(color, froth, foam), v_rel)), 1.0);
}
`;

// Wires (MeshBuilder.cable): two vertices per point on the axis, the normal is the direction of the wire, u its radius with the
// side as its sign. They become a band that faces the eye, half a pixel wider on each side than what it shows.
const LINE_VERTEX = `${GEOMETRY}
out vec3 v_rel;
out vec3 v_side;   // unit vector across the band
out vec3 v_out;    // unit vector from the axis towards the eye
out vec3 v_across; // metres from the axis, radius, size of a pixel in metres
out vec4 v_tint;

void main() {
  vec3 p = a_position;
  vec3 axis = a_normal.xyz;
  v_tint = vec4(toLinear(a_tint.rgb), a_tint.a);
#ifdef REPEATED
  p = vec3(dot(a_rowX, vec4(p, 1.0)), dot(a_rowY, vec4(p, 1.0)), dot(a_rowZ, vec4(p, 1.0)));
  axis = vec3(dot(a_rowX.xyz, axis), dot(a_rowY.xyz, axis), dot(a_rowZ.xyz, axis));
  v_fade = shareOf();
#endif
  vec3 rel = p + u_origin;
  axis = normalize(axis);
  vec3 side = cross(axis, rel);
  float turn = length(side);
  // A wire that points at the eye is a dot; any direction across it will do.
  side = turn > 1e-4 ? side / turn : normalize(cross(axis, abs(axis.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
  float depth = max(toClip(rel).w, 0.05);
  float pixel = 2.0 * depth / (u_lens.y * u_screen.y);
  float radius = abs(a_uv.x);
  float reach = max(radius, 0.5 * pixel) + 0.5 * pixel;
  v_side = side;
  v_out = normalize(cross(side, axis));
  if (dot(v_out, rel) > 0.0) v_out = -v_out;
  v_across = vec3(sign(a_uv.x) * reach, radius, pixel);
  v_rel = rel + side * v_across.x;
  gl_Position = toClip(v_rel);
}
`;

const LINE_FRAGMENT = `${DITHER}${FADE}${SKY}${TONE}${LIGHT}
in vec3 v_rel;
in vec3 v_side;
in vec3 v_out;
in vec3 v_across;
in vec4 v_tint;
layout(location = 0) out vec4 o_color;

void main() {
  float body = max(v_across.y, 0.5 * v_across.z);
  float alpha = clamp((body - abs(v_across.x)) / v_across.z + 0.5, 0.0, 1.0) * min(v_across.y / body, 1.0);
#ifdef FADES
  alpha *= abs(FADE_LEVEL); // it is mixed in anyway: no pattern needed
#endif
  if (alpha < 0.004) discard;
  // Round, seen from the eye: the light side of a wire stays light when it is thinner than a pixel.
  float t = clamp(v_across.x / body, -1.0, 1.0);
  vec3 n = normalize(v_side * t + v_out * sqrt(1.0 - t * t));
  vec4 tint = clamp(v_tint, 0.0, 1.0);
  Material m;
  m.albedo = tint.rgb;
  m.rough = 0.6;
  m.metal = 0.0;
  m.occlusion = 1.0;
  m.coat = 0.0;
  m.through = 0.0;
  m.flesh = 0.0;
  o_color = vec4(toneMap(throughAir(shade(m, v_rel, n, v_out, tint.a), v_rel)), alpha);
}
`;

// --- whole-screen passes -------------------------------------------------------------------------------------------------

// One triangle that covers the screen, without buffers.
const SCREEN_VERTEX = `
out vec2 v_ndc;
void main() {
  v_ndc = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
#ifdef AT_INFINITY
  gl_Position = vec4(v_ndc, u_lens.w > 0.0 ? 1.0 : 0.0, 1.0);
#else
  gl_Position = vec4(v_ndc, 0.0, 1.0);
#endif
}
`;

const SKY_FRAGMENT = `${DITHER}${SKY}${TONE}
uniform sampler2D uMacroMap;
in vec2 v_ndc;
layout(location = 0) out vec4 o_color;

// Thin, high cloud: a modelled fair-weather sky, not the record of any day. Photographs of Puri in the cool season show hardly any.
float cloudAt(vec2 at) {
  float drift = u_eye.w * 0.004;
  float d = texture(uMacroMap, at * 0.021 + vec2(drift, drift * 0.4)).r * 0.55;
  d += texture(uMacroMap, at.yx * 0.063 + drift).g * 0.28;
  d += texture(uMacroMap, at * 0.19 - drift).b * 0.17;
  return smoothstep(0.62 - 0.3 * u_skyAxis.w, 0.86 - 0.3 * u_skyAxis.w, d);
}

void main() {
  vec3 d = normalize(mat3(u_camera) * vec3(v_ndc / u_lens.xy, -1.0));
  vec3 color = skyAt(d, 0.0);
  float toSun = dot(d, u_sunDir.xyz);
  // Computed for every pixel: texture lookups must not depend on a condition that differs between neighbours.
  float cloud = cloudAt(d.xz / max(d.y, 0.03) * 6.0) * smoothstep(0.05, 0.3, d.y);
  vec3 lit = u_sunLight.rgb * (0.16 + 0.5 * pow(max(toSun, 0.0), 12.0)) + skyAt(vec3(0.0, 1.0, 0.0), 3.0) * 1.3;
  color = mix(color, lit, cloud * 0.08);
  float disc = smoothstep(0.9999855, 0.9999905, toSun);
  float glow = 0.35 * pow(max(toSun, 0.0), 1500.0) + 0.05 * pow(max(toSun, 0.0), 120.0);
  color += u_sunLight.rgb * (disc * 40.0 * (1.0 - 0.8 * cloud) + glow);
  // The target rounds to 8 bits on the sRGB curve, whose steps grow with the brightness: so does the noise that hides them.
  vec3 shown = toneMap(color);
  o_color = vec4(shown + (ditherAt(gl_FragCoord.xy) - 0.5) * (2.2 / 255.0) * sqrt(shown), 1.0);
}
`;

// Ambient occlusion from the depth buffer at half resolution: horizon search in two slices per pixel (after Jimenez et al.,
// "Practical Real-Time Strategies for Accurate Indirect Occlusion", 2016).
const OCCLUSION_FRAGMENT = `${DEPTH_READING}
in vec2 v_ndc;
layout(location = 0) out vec4 o_color;
const float PI = 3.14159265359;
const float RADIUS = 1.6; // metres
const float ENDS = ${CORNERS.toFixed(1)}; // metres away; the depth reaches at least as far

// Direction along a surface: the smaller of the two one-sided differences does not jump across an edge.
vec3 along(vec3 p, vec2 uv, vec2 texel) {
  vec3 a = pointAt(uv + texel) - p;
  vec3 b = p - pointAt(uv - texel);
  return abs(a.z) < abs(b.z) ? a : b;
}

void main() {
  vec2 uv = v_ndc * 0.5 + 0.5;
  vec3 p = pointAt(uv);
  if (-p.z > ENDS) {
    o_color = vec4(1.0);
    return;
  }
  vec2 texel = 1.0 / vec2(textureSize(u_depth, 0));
  vec3 n = normalize(cross(along(p, uv, vec2(texel.x, 0.0)), along(p, uv, vec2(0.0, texel.y))));
  vec3 v = normalize(-p);
  vec2 cell = mod(gl_FragCoord.xy, 4.0);
  float turn = (cell.x * 4.0 + cell.y + 0.5) / 16.0;
  float start = fract(turn * 7.0 + 0.37);
  float reach = min(RADIUS * u_lens.y * 0.5 / -p.z, 0.25); // share of the screen height
  float sum = 0.0;
  for (int i = 0; i < 2; i++) {
    float angle = PI * (float(i) + turn) * 0.5;
    vec2 dir = vec2(cos(angle), sin(angle));
    vec3 axis = normalize(cross(vec3(dir, 0.0), v));
    vec3 tangent = cross(v, axis);
    vec3 flatN = n - axis * dot(n, axis);
    float weight = max(length(flatN), 1e-4);
    float tilt = sign(dot(flatN, tangent)) * acos(clamp(dot(flatN, v) / weight, -1.0, 1.0));
    float lowest1 = cos(tilt + 0.5 * PI);
    float lowest2 = cos(tilt - 0.5 * PI);
    float c1 = lowest1;
    float c2 = lowest2;
    for (int k = 0; k < 5; k++) {
      float s = (float(k) + start) / 5.0;
      vec2 off = dir * (s * s * reach + 1.5 * texel.y) * vec2(u_screen.y * u_screen.z, 1.0);
      vec3 d1 = pointAt(uv + off) - p;
      vec3 d2 = pointAt(uv - off) - p;
      float l1 = max(length(d1), 1e-4);
      float l2 = max(length(d2), 1e-4);
      float w1 = clamp(2.0 - 2.0 * l1 / RADIUS, 0.0, 1.0);
      float w2 = clamp(2.0 - 2.0 * l2 / RADIUS, 0.0, 1.0);
      c1 = max(c1, mix(lowest1, dot(d1, v) / l1, w1));
      c2 = max(c2, mix(lowest2, dot(d2, v) / l2, w2));
    }
    float h1 = tilt + min(acos(clamp(c1, -1.0, 1.0)) - tilt, 0.5 * PI);
    float h2 = tilt + max(-acos(clamp(c2, -1.0, 1.0)) - tilt, -0.5 * PI);
    float bent = cos(tilt) + 2.0 * h1 * sin(tilt) - cos(2.0 * h1 - tilt) + cos(tilt) + 2.0 * h2 * sin(tilt) - cos(2.0 * h2 - tilt);
    sum += weight * 0.25 * bent;
  }
  o_color = vec4(mix(clamp(sum * 0.5, 0.0, 1.0), 1.0, smoothstep(0.75 * ENDS, ENDS, -p.z)), 0.0, 0.0, 1.0);
}
`;

// Averages the 4 x 4 pixels over which the search directions repeat, without mixing near and far.
const SMOOTH_FRAGMENT = `${DEPTH_READING}
uniform sampler2D u_source;
in vec2 v_ndc;
layout(location = 0) out vec4 o_color;

void main() {
  vec2 uv = v_ndc * 0.5 + 0.5;
  vec2 texel = 1.0 / vec2(textureSize(u_source, 0));
  float here = distanceAt(uv);
  float sum = 0.0;
  float weights = 0.0;
  for (int x = 0; x < 4; x++) {
    for (int y = 0; y < 4; y++) {
      vec2 at = uv + (vec2(float(x), float(y)) - 1.5) * texel;
      float w = exp(-abs(distanceAt(at) - here) / (0.02 * here + 0.05)) + 1e-4;
      sum += textureLod(u_source, at, 0.0).r * w;
      weights += w;
    }
  }
  o_color = vec4(sum / weights, 0.0, 0.0, 1.0);
}
`;

// Final copy to the page: scales up if rendered smaller, sharpens slightly in that case, encodes sRGB.
const PRESENT_FRAGMENT = `${DITHER}
uniform sampler2D u_source;
uniform float u_sharpen;
in vec2 v_ndc;
layout(location = 0) out vec4 o_color;

void main() {
  vec2 uv = v_ndc * 0.5 + 0.5;
  vec3 c = textureLod(u_source, uv, 0.0).rgb;
  if (u_sharpen > 0.0) {
    vec2 t = 1.0 / vec2(textureSize(u_source, 0));
    vec3 around = 0.25 * (textureLod(u_source, uv + vec2(t.x, 0.0), 0.0).rgb + textureLod(u_source, uv - vec2(t.x, 0.0), 0.0).rgb
      + textureLod(u_source, uv + vec2(0.0, t.y), 0.0).rgb + textureLod(u_source, uv - vec2(0.0, t.y), 0.0).rgb);
    c = clamp(c + (c - around) * u_sharpen, 0.0, 1.0);
  }
  vec3 encoded = mix(12.92 * c, 1.055 * pow(max(c, vec3(1e-5)), vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c));
  o_color = vec4(encoded + (ditherAt(gl_FragCoord.xy) - 0.5) / 255.0, 1.0);
}
`;

/** Every program of the renderer: name -> {vertex, fragment}. */
export const PROGRAMS = {};
const add = (name, defines, vertex, fragment) => {
  PROGRAMS[name] = { vertex: program(defines, vertex), fragment: program(defines, fragment) };
};
// Suffix: '' whole, 'Fading' while one piece takes over from another, 'Repeated' for many copies in one call, 'Posed' for
// copies with a skeleton.
for (const [suffix, ways] of Object.entries({ '': [], Fading: ['FADING'], Repeated: ['REPEATED'] })) {
  add(`opaque${suffix}`, ways, SOLID_VERTEX, SOLID_FRAGMENT);
  add(`cutout${suffix}`, [...ways, 'CUTOUT'], SOLID_VERTEX, SOLID_FRAGMENT);
  add(`sign${suffix}`, [...ways, 'SIGN'], SOLID_VERTEX, SOLID_FRAGMENT);
  add(`depth${suffix}`, ways, SOLID_VERTEX, DEPTH_FRAGMENT);
  add(`depthCutout${suffix}`, [...ways, 'CUTOUT'], SOLID_VERTEX, DEPTH_FRAGMENT);
  add(`line${suffix}`, ways, LINE_VERTEX, LINE_FRAGMENT);
  if (suffix === 'Fading') continue;
  add(`shadow${suffix}`, [...ways, 'SHADOW'], SOLID_VERTEX, DEPTH_FRAGMENT);
  add(`shadowCutout${suffix}`, [...ways, 'SHADOW', 'CUTOUT'], SOLID_VERTEX, DEPTH_FRAGMENT);
}
// Figures, in the pass that shows both sides. Nothing in them has holes, so the programs do not look for any. Only where one sees the
// cloth does the vertex shader hand on what it is like: values that do not change across a triangle cost an extra step on Direct3D.
add('cutoutPosed', ['REPEATED', 'POSED', 'CLOTH'], SOLID_VERTEX, SOLID_FRAGMENT);
add('depthCutoutPosed', ['REPEATED', 'POSED'], SOLID_VERTEX, DEPTH_FRAGMENT);
add('shadowCutoutPosed', ['REPEATED', 'POSED', 'SHADOW'], SOLID_VERTEX, DEPTH_FRAGMENT);
// What hangs over the street, from below, and what it leaves of the sky: see cover.js.
add('cover', ['SHADOW'], SOLID_VERTEX, COVER_FRAGMENT);
add('coverRepeated', ['REPEATED', 'SHADOW'], SOLID_VERTEX, COVER_FRAGMENT);
add('canopy', [], SCREEN_VERTEX, CANOPY_FRAGMENT);
add('water', [], WATER_VERTEX, WATER_FRAGMENT);
add('waterFading', ['FADING'], WATER_VERTEX, WATER_FRAGMENT);
add('sky', ['AT_INFINITY'], SCREEN_VERTEX, SKY_FRAGMENT);
add('occlusion', [], SCREEN_VERTEX, OCCLUSION_FRAGMENT);
add('smooth', [], SCREEN_VERTEX, SMOOTH_FRAGMENT);
add('under', [], UNDER_VERTEX, DEPTH_READING + UNDER_FRAGMENT);
add('present', [], SCREEN_VERTEX, PRESENT_FRAGMENT);
