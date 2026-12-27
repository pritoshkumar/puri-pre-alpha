// Draws one frame:
//   1. shadow maps: three cascades side by side in one depth texture; now and then the map of what hangs over the street
//   2. depth at half size, and from it the darkness of corners and gaps
//   3. the picture with all its light, multisampled, already with the tone curve applied; sky and wires last
//   4. resolved, scaled to the window, encoded
// See docs/ARCHITECTURE.md section 10. Nothing here depends on a browser beyond the WebGL 2 context itself.

import { cascadePlanes, fitCascades } from './cascades.js';
import { Cover } from './cover.js';
import { CASCADES, FRAME_FLOATS, FrameData } from './frame_block.js';
import { SKIN_STRIDE, STRIDE } from '../stream/pack.js';
import { INSTANCE_STRIDE, Mesh, Programs, UNITS, capabilities, createTarget, createTexture } from './gl.js';
import { adaptation, balanced, exposureOf, harmonicTerms, skyLevels, wallLight } from './light_maps.js';
import { boxVisible, frustumPlanes, lookDirection, multiply, perspective, viewRotation } from './math.js';
import { RUNS, runsOf } from './scene.js';
import { CORNERS, PROGRAMS, SURF } from './shaders.js';
import { materialTable } from './textures.js';
import { Undersides } from './undersides.js';

const NEAR = 0.08;
const FAR = 8000;
/**
 * From how many metres on something one metre high no longer matters. Its shadow on level ground, seen from the height of a man
 * d metres away, is about 2200 h / d^2 pixels high in a picture of 1080 lines: less than half a pixel at 75 m, times the root of h.
 */
const WORTH = Object.freeze({ shadow: 75, corner: 60 });
/** The same when still water is in sight: what stands around it is looked up in the depth of the picture. */
const MIRRORED = Object.freeze({ to: 420, worth: 150 });
/** Farther away than this still water looks like the sea: it takes on the colour of the sky. Metres. */
const STILL = 300;
/** Programs that need no vertices; all but `under` fill a whole picture. */
const SCREENS = new Set(['occlusion', 'smooth', 'under', 'sky', 'present', 'canopy']);
const IDENTITY = Float32Array.from({ length: 16 }, (_, i) => (i % 5 ? 0 : 1));
/**
 * Exponent, shoulder, gain of the tone curve in shaders.js, and strength of colours: cameras print them a little stronger than life.
 * The exponent is set so that about as much of a street is dark as on daylight photographs of Grand Road (6 to 10 % of what is not sky
 * under a brightness of 30, 12 to 20 % under 45); it makes colours stronger by itself.
 */
export const TONE = Object.freeze([1.4, 0.602, 1.08, 1.06]);

/**
 * Share of its brightness with which the sky is shown, itself, in the haze before distant houses and in what mirrors it. Its light on
 * the town is all there. Computed, it is 1.5 to 1.6 times as bright as the sunlit road; on photographs of Puri in the cool season it
 * is 1.2 to 1.4 times, because neither film nor eye takes in the whole range.
 */
const SHOWN = 0.68;

export const QUALITY = Object.freeze({
  high: Object.freeze({ scale: 1, samples: 4, shadow: 2048, ends: [14, 55, 220] }),
  medium: Object.freeze({ scale: 1, samples: 4, shadow: 1536, ends: [12, 45, 160] }),
  low: Object.freeze({ scale: 0.75, samples: 2, shadow: 1024, ends: [12, 40, 130] }),
});

export class Renderer {
  /**
   * @param {WebGL2RenderingContext} gl
   * @param {{scale: number, samples: number, shadow: number, ends: number[]}} [quality]
   */
  constructor(gl, quality = QUALITY.high) {
    this.gl = gl;
    this.caps = capabilities(gl);
    /** Depth runs from 1 at the eye to 0 at infinity where possible: exact even at 8 km. */
    this.reversed = this.caps.clip !== null;
    this.programs = new Programs(gl, PROGRAMS);
    this.block = new FrameData();
    this.blockBuffer = gl.createBuffer();
    gl.bindBuffer(gl.UNIFORM_BUFFER, this.blockBuffer);
    gl.bufferData(gl.UNIFORM_BUFFER, FRAME_FLOATS * 4, gl.DYNAMIC_DRAW);
    this.empty = gl.createVertexArray(); // for passes that need no vertices
    this.sky = createTexture(gl, { format: gl.RGBA16F, width: 64, height: 96, levels: 7, min: gl.LINEAR_MIPMAP_LINEAR });
    this.signs = createTexture(gl, { format: gl.SRGB8_ALPHA8, width: 1, height: 1 });
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([128, 128, 128, 255]));
    const surf = SURF.image();
    this.surf = createTexture(gl, { format: gl.RGBA32F, width: surf.width, height: surf.height, min: gl.NEAREST, mag: gl.NEAREST });
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, surf.width, surf.height, gl.RGBA, gl.FLOAT, surf.data);
    this.cover = new Cover(gl);
    this.width = 0;
    this.height = 0;
    this.targets = null;
    /** Joints and colours of all figures in the picture, kept by people.js. @type {WebGLTexture | null} */
    this.poses = null;
    this.#newStats();
    /** Measures the parts of a frame on the graphics card, if somebody wants to know. @type {import('./gpu_timer.js').GpuTimer | null} */
    this.timer = null;
    this.setQuality(quality);
  }

  #newStats() {
    /** Draw calls and triangles, all together and in each part of the frame. */
    this.stats = { calls: 0, triangles: 0, pieces: 0, parts: {} };
  }

  /** The next part of the frame begins. */
  #part(name) {
    this.stats.parts[name] = this.part = { calls: 0, triangles: 0 };
    this.timer?.part(name);
  }

  #count(triangles) {
    const { stats, part } = this;
    stats.calls++;
    stats.triangles += triangles;
    part.calls++;
    part.triangles += triangles;
  }

  setQuality(quality) {
    const { gl } = this;
    this.quality = quality;
    if (this.shadows) {
      gl.deleteTexture(this.shadows.texture);
      this.shadows.target.dispose();
    }
    const texture = createTexture(gl, { format: gl.DEPTH_COMPONENT32F, width: quality.shadow * CASCADES, height: quality.shadow, compare: true });
    this.shadows = { texture, target: createTarget(gl, { depth: texture }) };
    if (this.outer) this.resize(...this.outer);
  }

  /** @param {number} width pixels of the window @param {number} height */
  resize(width, height) {
    const { gl, quality } = this;
    this.outer = [width, height];
    this.width = Math.max(2, Math.round(width * quality.scale));
    this.height = Math.max(2, Math.round(height * quality.scale));
    this.targets?.dispose();
    const [w, h] = [this.width, this.height];
    const [hw, hh] = [Math.ceil(w / 2), Math.ceil(h / 2)];
    const nearest = { min: gl.NEAREST, mag: gl.NEAREST };
    const depth = createTexture(gl, { format: gl.DEPTH_COMPONENT32F, width: hw, height: hh, ...nearest });
    const raw = createTexture(gl, { format: gl.R8, width: hw, height: hh });
    const ambient = createTexture(gl, { format: gl.R8, width: hw, height: hh });
    const picture = createTexture(gl, { format: gl.SRGB8_ALPHA8, width: w, height: h });
    const samples = Math.min(quality.samples, this.caps.maxSamples);
    const targets = {
      half: createTarget(gl, { depth }),
      raw: createTarget(gl, { color: raw }),
      ambient: createTarget(gl, { color: ambient }),
      samples: createTarget(gl, { samples, width: w, height: h, colorFormat: gl.SRGB8_ALPHA8, depthFormat: gl.DEPTH_COMPONENT32F }),
      picture: createTarget(gl, { color: picture }),
    };
    this.targets = {
      ...targets, size: [hw, hh], depth, raw, ambient, picture, rawTarget: targets.raw, ambientTarget: targets.ambient, pictureTarget: targets.picture,
      dispose() {
        for (const t of Object.values(targets)) t.dispose();
        for (const t of [depth, raw, ambient, picture]) gl.deleteTexture(t);
      },
    };
  }

  /** @param {import('./atmosphere.js').Daylight} physical */
  setDaylight(physical) {
    const { gl } = this;
    const daylight = balanced(physical);
    this.daylight = daylight;
    this.exposure = exposureOf(daylight);
    gl.activeTexture(gl.TEXTURE0 + UNITS.u_skyTable);
    gl.bindTexture(gl.TEXTURE_2D, this.sky);
    skyLevels({ ...daylight, sky: daylight.sky.map((v) => v * SHOWN) }).forEach(({ width, height, data }, level) => gl.texSubImage2D(gl.TEXTURE_2D, level, 0, 0, width, height, gl.RGBA, gl.FLOAT, data));
  }

  /** The atlas with the lettering of all signs. @param {{width: number, height: number, data: Uint8Array}} atlas */
  setSigns({ width, height, data }) {
    const { gl } = this;
    gl.deleteTexture(this.signs);
    this.signs = createTexture(gl, {
      format: gl.SRGB8_ALPHA8, width, height, levels: Math.floor(Math.log2(Math.max(width, height))) + 1, min: gl.LINEAR_MIPMAP_LINEAR, anisotropy: this.caps.maxAnisotropy,
    });
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.generateMipmap(gl.TEXTURE_2D);
  }

  /** @param {import('./textures.js').MaterialTextures} materials */
  setMaterials(materials) {
    this.materials = materials;
  }

  /** Call until it returns 1; throws when a shader cannot be used. */
  prepare() {
    const share = this.programs.poll();
    if (share === 1 && !this.tableSent) {
      this.tableSent = true;
      const table = materialTable();
      for (const name of this.programs.ready.keys()) {
        const at = this.programs.use(name);
        if (at.u_layers) this.gl.uniform4fv(at.u_layers, table);
      }
    }
    return share;
  }

  /**
   * @param {{eye: number[], yaw: number, pitch: number, roll?: number, fovY: number}} view
   * @param {import('./scene.js').Scene} scene
   * @param {import('./town_map.js').TownMap} town
   * @param {{time?: number, open?: number, dazzle?: number, clouds?: number, under?: import('./undersides.js').Undersides | null}} [moment]
   *   time in seconds; open and dazzle: what the eye is used to, see adaptation(); under: the undersides of vehicles near the eye
   */
  render(view, scene, town, { time = 0, open = 1, dazzle = 0, clouds = 0.35, under = null } = {}) {
    const { gl, reversed, quality, targets } = this;
    const { eye, yaw, pitch, roll = 0, fovY } = view;
    const aspect = this.width / this.height;
    const rotation = viewRotation(yaw, pitch, roll);
    const projection = perspective(fovY, aspect, { near: NEAR, far: FAR, reversed });
    const viewProjection = multiply(projection, rotation);
    const { sunDir } = this.daylight;
    const cascades = fitCascades({ eye, look: lookDirection(yaw, pitch), fovY, aspect }, sunDir, { ends: quality.ends, size: quality.shadow });
    this.#newStats();

    town.update(eye[0], eye[2]);
    scene.update(eye);
    const moved = this.cover.follow(eye);
    this.#sendFrame({ eye, rotation, projection, viewProjection, cascades, town, time, clouds, exposure: this.exposure * adaptation(open, dazzle) });
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, this.blockBuffer);
    this.#bind(UNITS.u_skyTable, this.sky);
    this.#bind(UNITS.u_shadow, this.shadows.texture);
    this.#bind(UNITS.u_ambient, targets.ambient);
    this.#bind(UNITS.u_townMap, town.texture);
    this.#bind(UNITS.u_signs, this.signs);
    this.#bind(UNITS.u_surf, this.surf);
    this.#bind(UNITS.u_canopy, this.cover.map);
    if (this.poses) this.#bind(UNITS.u_poses, this.poses);
    this.#bind(UNITS.u_depth, targets.depth);
    this.materials.bind();

    const planes = frustumPlanes(viewProjection, reversed);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    this.#part('shadows');
    this.#drawShadows(cascades, scene, eye, planes, lookDirection(yaw, pitch));
    if (moved) {
      this.#part('covers');
      this.#drawCover(scene, eye);
    }

    // Everything else is seen from the eye.
    this.#part('corners');
    if (reversed) this.caps.clip.clipControlEXT(this.caps.clip.LOWER_LEFT_EXT, this.caps.clip.ZERO_TO_ONE_EXT);
    gl.depthFunc(reversed ? gl.GEQUAL : gl.LEQUAL);
    gl.clearDepth(reversed ? 0 : 1);
    const pieces = scene.visible(planes);
    this.stats.pieces = pieces.length;
    const mirrors = mirroring(pieces, eye, planes);
    const reach = mirrors ? { to: MIRRORED.to, worth: MIRRORED.worth } : { to: CORNERS, worth: WORTH.corner };

    gl.bindFramebuffer(gl.FRAMEBUFFER, targets.half.framebuffer);
    gl.viewport(0, 0, ...targets.size);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    const close = pieces.filter((p) => p.distance < reach.to);
    const closeCopies = scene.copies(eye, planes, reach);
    const nearby = { planes, to: reach.to };
    this.#drawPass(close, closeCopies, eye, 'opaque', 'depth', nearby);
    this.#drawPass(close, closeCopies, eye, 'sign', 'depth', nearby);
    this.#drawPass(close, closeCopies, eye, 'cutout', 'depthCutout', nearby);
    gl.disable(gl.DEPTH_TEST);
    this.#screen('occlusion', targets.rawTarget.framebuffer, targets.size);
    this.#bind(UNITS.u_source, targets.raw);
    this.#screen('smooth', targets.ambientTarget.framebuffer, targets.size);
    if (under?.count) {
      under.draw(gl, this.programs.use('under'));
      this.#count(12 * under.count);
    }

    this.#part('picture');
    gl.enable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, targets.samples.framebuffer);
    gl.viewport(0, 0, this.width, this.height);
    gl.clear(gl.DEPTH_BUFFER_BIT); // the sky covers what nothing else does: no need to clear the colour
    const copies = scene.copies(eye, planes);
    const all = { planes };
    this.#drawPass(pieces, copies, eye, 'opaque', 'opaque', all);
    this.#drawPass(pieces, copies, eye, 'sign', 'sign', all);
    if (!mirrors) this.#drawPass(pieces, copies, eye, 'water', 'water', all); // before what is behind it
    this.#drawPass(pieces, copies, eye, 'cutout', 'cutout', all);
    gl.depthMask(false);
    this.#screen('sky', null, null);
    if (mirrors) {
      // Still water shows what has been drawn up to here, so it comes last.
      this.#resolve(true);
      this.#bind(UNITS.u_source, targets.picture);
      gl.bindFramebuffer(gl.FRAMEBUFFER, targets.samples.framebuffer);
      gl.depthMask(true);
      this.#drawPass(pieces, copies, eye, 'water', 'water', all, null, 1);
      gl.depthMask(false);
    }
    // Wires hide only a part of what is behind them, so that has to be there already.
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    this.#drawPass(pieces, copies, eye, 'line', 'line', all);
    gl.disable(gl.BLEND);
    gl.depthMask(true);

    this.#part('window');
    this.#resolve(false);

    gl.disable(gl.DEPTH_TEST);
    this.#bind(UNITS.u_source, targets.picture);
    const at = this.programs.use('present');
    gl.uniform1f(at.u_sharpen, quality.scale < 1 ? 0.45 : 0);
    this.#screen('present', undefined, this.outer);
    gl.bindVertexArray(null);
    return this.stats;
  }

  /** Average the samples of every pixel into one picture. @param {boolean} more is there anything to be drawn on top of them? */
  #resolve(more) {
    const { gl, targets, width, height } = this;
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, targets.samples.framebuffer);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, targets.pictureTarget.framebuffer);
    gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    if (!more) gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);
  }

  /**
   * Draw a triangle without size with every program there is, after the first real frame. Some drivers finish their work on a
   * shader only when it is used for the first time; without this that would be a hitch somewhere on the way.
   */
  warm() {
    if (this.warmed) return;
    this.warmed = true;
    const { gl, targets } = this;
    const triangle = { vertices: new ArrayBuffer(3 * STRIDE), indices: new Uint16Array([0, 1, 2]), vertexCount: 3 };
    const copy = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, copy);
    gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(INSTANCE_STRIDE), gl.STATIC_DRAW);
    const meshes = { Whole: new Mesh(gl, triangle), Repeated: new Mesh(gl, triangle, copy), Posed: new Mesh(gl, { ...triangle, skin: new ArrayBuffer(3 * SKIN_STRIDE) }, copy) };
    gl.enable(gl.DEPTH_TEST);
    for (const name of this.programs.ready.keys()) {
      if (SCREENS.has(name)) continue; // the first frame has used them, or it is `under`, see below
      const how = /(Repeated|Posed)$/.exec(name)?.[1] ?? 'Whole';
      const target = name.startsWith('shadow') ? this.shadows.target : name.startsWith('cover') ? this.cover.pictureTarget : name.startsWith('depth') ? targets.half : targets.samples;
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
      const at = this.programs.use(name);
      if (at.u_origin) gl.uniform3f(at.u_origin, 0, 0, 0);
      if (at.u_light) gl.uniformMatrix4fv(at.u_light, false, IDENTITY);
      if (at.u_range) gl.uniform4f(at.u_range, -2, -1, 1e8, 2e8);
      if (at.u_fade) gl.uniform1f(at.u_fade, 0.5);
      if (at.u_sway) gl.uniform1f(at.u_sway, 0);
      if (at.u_mirror) gl.uniform1f(at.u_mirror, 0);
      if (how === 'Whole') meshes.Whole.draw();
      else meshes[how].drawCopies(1);
    }
    gl.disable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, targets.ambientTarget.framebuffer);
    gl.bindVertexArray(this.empty);
    const deep = new Undersides();
    deep.add('saloon', 0, -9000, 0, 0, 0);
    deep.draw(gl, this.programs.use('under'));
    gl.bindVertexArray(null);
    for (const mesh of Object.values(meshes)) mesh.dispose();
    gl.deleteBuffer(copy);
  }

  #bind(unit, texture) {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, texture);
  }

  #sendFrame({ eye, rotation, projection, viewProjection, cascades, town, time, clouds, exposure }) {
    const { gl, block, daylight, width, height } = this;
    const { sun, sunDir, axis, harmonics, extinction } = daylight;
    block.set('u_viewProj', viewProjection);
    block.set('u_camera', transposed(rotation));
    cascades.forEach((c, i) => {
      block.set('u_cascades', c.matrix, i);
      block.set('u_cascadeInfo', [c.far, c.texel, 0, 0], i);
    });
    block.set('u_eye', [...eye, time % 3600]);
    block.set('u_sunDir', sunDir);
    block.set('u_sunLight', sun.map((v) => v * exposure));
    block.set('u_harmonics', harmonicTerms(harmonics, exposure));
    block.set('u_wallLight', wallLight(daylight, exposure));
    block.set('u_skyAxis', [...axis, exposure, clouds]);
    block.set('u_haze', extinction);
    block.set('u_town', town.uniform(eye[0], eye[2]));
    block.set('u_cover', this.cover.uniform(eye));
    block.set('u_screen', [width, height, 1 / width, 1 / height]);
    block.set('u_lens', [projection[0], projection[5], NEAR, this.reversed ? 0 : FAR]);
    block.set('u_tone', TONE);
    gl.bindBuffer(gl.UNIFORM_BUFFER, this.blockBuffer);
    gl.bufferData(gl.UNIFORM_BUFFER, block.array, gl.DYNAMIC_DRAW);
  }

  #drawShadows(cascades, scene, eye, planes, look) {
    const { gl, quality } = this;
    const [sunX, sunY, sunZ] = this.daylight.sunDir;
    /** @type {[number, number]} */
    const slope = [-sunX / sunY, -sunZ / sunY];
    const size = quality.shadow;
    if (this.reversed) this.caps.clip.clipControlEXT(this.caps.clip.LOWER_LEFT_EXT, this.caps.clip.NEGATIVE_ONE_TO_ONE_EXT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadows.target.framebuffer);
    gl.viewport(0, 0, size * CASCADES, size);
    gl.clearDepth(1);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1.5, 4);
    let near = 0;
    cascades.forEach((c, i) => {
      gl.viewport(size * i, 0, size, size);
      // Only what throws its shadow into the slice of the view that this map is for; slices overlap a little.
      const seen = Float64Array.from([...planes.subarray(0, 16), ...look, -near * 0.85, ...look.map((v) => -v), c.far]);
      const sight = { planes: seen, light: cascadePlanes(c.matrix), slope };
      const pieces = scene.casters(sight, eye, i < CASCADES - 1);
      const copies = scene.copies(eye, seen, { from: near, to: c.far, worth: WORTH.shadow, slope });
      near = c.far;
      const light = Float32Array.from(c.matrix);
      // Both sides cast: walls without thickness would let the sun through otherwise.
      this.#drawPass(pieces, copies, eye, 'opaque', 'shadow', sight, light);
      this.#drawPass(pieces, copies, eye, 'sign', 'shadow', sight, light);
      this.#drawPass(pieces, copies, eye, 'cutout', 'shadowCutout', sight, light);
    });
    gl.disable(gl.POLYGON_OFFSET_FILL);
  }

  /** What hangs over the street around the eye, and how much of the sky it leaves. Vehicles and people are gone too soon to count. */
  #drawCover(scene, eye) {
    const { gl, cover } = this;
    const planes = cover.planes(eye);
    const pieces = scene.visible(planes).filter((p) => p.level > 0);
    const copies = scene.copies(eye, planes).filter((c) => c.how === 'Repeated' && c.sway >= 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, cover.pictureTarget.framebuffer);
    gl.viewport(0, 0, ...cover.pictureSize);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    for (const pass of ['opaque', 'cutout']) this.#drawPass(pieces, copies, eye, pass, 'cover', { planes }, cover.matrix(eye));
    gl.disable(gl.DEPTH_TEST);
    this.#bind(UNITS.u_source, cover.picture);
    this.#screen('canopy', cover.mapTarget.framebuffer, cover.mapSize);
    gl.enable(gl.DEPTH_TEST);
  }

  /**
   * @param {string} pass which geometry @param {string} program family of programs @param {import('./scene.js').Sight} sight what matters
   * @param {Float32Array | null} [light] shadow matrix @param {number} [mirror] 1: u_source shows what stands around still water
   */
  #drawPass(pieces, copies, eye, pass, program, sight, light = null, mirror = 0) {
    const { gl, programs } = this;
    if (light || pass === 'cutout' || pass === 'line') gl.disable(gl.CULL_FACE);
    else gl.enable(gl.CULL_FACE);
    if (program === 'cutout') gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);

    // Whole pieces first, nearest first; then the few that are just taking over from one another.
    for (const fading of light ? [false] : [false, true]) {
      let at = null;
      for (const piece of pieces) {
        const mesh = piece.meshes[pass];
        if (!mesh || (!light && Math.abs(piece.level) < 1 !== fading)) continue;
        const runs = runsOf(mesh, piece, eye, sight);
        if (!runs) continue;
        if (!at) {
          at = programs.use(fading ? `${program}Fading` : program);
          if (light) gl.uniformMatrix4fv(at.u_light, false, light);
          if (at.u_mirror) gl.uniform1f(at.u_mirror, mirror);
        }
        if (fading) gl.uniform1f(at.u_fade, piece.level);
        gl.uniform3f(at.u_origin, piece.origin[0] - eye[0], piece.origin[1] - eye[1], piece.origin[2] - eye[2]);
        for (let k = 0; k < runs; k++) {
          mesh.draw(RUNS[2 * k + 1], RUNS[2 * k]);
          this.#count(RUNS[2 * k + 1] / 3);
        }
      }
    }

    for (const how of ['Repeated', 'Posed']) {
      let at = null;
      for (const group of copies) {
        const mesh = group.passes[pass];
        const count = mesh ? (light ? mesh.casts : mesh.count) : 0;
        if (!count || group.how !== how) continue;
        if (!at) {
          at = programs.use(program + how);
          if (light) gl.uniformMatrix4fv(at.u_light, false, light);
        }
        const { anchor, range, runs } = group;
        gl.uniform3f(at.u_origin, anchor[0] - eye[0], anchor[1] - eye[1], anchor[2] - eye[2]);
        gl.uniform4f(at.u_range, range[0], range[1], range[2], range[3]);
        if (at.u_sway) gl.uniform1f(at.u_sway, group.sway);
        for (let k = 0; k < runs.length; k += 2) {
          mesh.drawCopies(runs[k + 1], count, runs[k]);
          this.#count((count / 3) * runs[k + 1]);
        }
      }
    }
    if (program === 'cutout') gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
  }

  /** @param {WebGLFramebuffer | null | undefined} framebuffer null: stay with the current one; undefined: the window */
  #screen(name, framebuffer, size) {
    const { gl } = this;
    this.programs.use(name);
    if (framebuffer !== null) gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer ?? null);
    if (size) gl.viewport(0, 0, size[0], size[1]);
    gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(this.empty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    this.#count(0);
  }
}

/** Is there still water in sight, near enough to know in it what stands around it? @param {any[]} pieces those that can be seen */
function mirroring(pieces, eye, planes) {
  return pieces.some(({ still, origin, level }) => {
    if (!still || level < 0) return false;
    const [x, y, z] = origin.map((v, k) => v - eye[k]);
    const [x0, y0, z0, x1, y1, z1] = still;
    return Math.hypot(Math.max(x + x0, 0, -x - x1), Math.max(z + z0, 0, -z - z1)) < STILL && boxVisible(planes, x + x0, y + y0, z + z0, x + x1, y + y1, z + z1);
  });
}

/** The transpose of a rotation is its inverse. */
const transposed = (m) => Float64Array.from({ length: 16 }, (_, i) => m[(i % 4) * 4 + (i >> 2)]);
