// Thin helpers over WebGL 2. They throw when something fails instead of silently drawing nothing.

import { SKIN_STRIDE, STRIDE } from '../stream/pack.js';

/** Every sampler has a texture unit of its own: units are set once per program, textures bound once per pass. */
export const UNITS = Object.freeze({
  u_skyTable: 0, u_shadow: 1, u_ambient: 2, u_townMap: 3, u_colorBig: 4, u_reliefBig: 5, u_colorSmall: 6, u_reliefSmall: 7,
  uMacroMap: 8, u_signs: 9, u_depth: 10, u_source: 11, u_surf: 12, u_poses: 13, u_cloth: 14, u_canopy: 15,
});
const PLAIN_UNIFORMS = ['u_origin', 'u_fade', 'u_light', 'u_range', 'u_sway', 'u_layers', 'u_sharpen', 'u_mirror', 'u_under'];
const INVALID_INDEX = 0xffffffff;

export function openContext(canvas) {
  let why = '';
  canvas.addEventListener('webglcontextcreationerror', (e) => { why = e.statusMessage ? ` It says: ${e.statusMessage}` : ''; }, { once: true });
  const gl = canvas.getContext('webgl2', { alpha: false, depth: false, stencil: false, antialias: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error(`This browser does not offer WebGL 2, which this program needs.${why}`);
  // Which corner of a triangle gives it the values that do not change across it does not matter here. The first one is what
  // Direct3D takes; for the last one the browser has to put another step behind every figure.
  const corner = gl.getExtension('WEBGL_provoking_vertex');
  corner?.provokingVertexWEBGL(corner.FIRST_VERTEX_CONVENTION_WEBGL);
  return gl;
}

/** What the graphics driver offers beyond the minimum, and what it calls itself. */
export function capabilities(gl) {
  const anisotropic = gl.getExtension('EXT_texture_filter_anisotropic');
  const names = gl.getExtension('WEBGL_debug_renderer_info');
  const card = String(gl.getParameter(names ? names.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? '');
  return {
    card,
    /** Drawn by the processor instead of a graphics card, for example over some remote desktops: far too slow. */
    software: /swiftshader|llvmpipe|softpipe|basic render|software/i.test(card),
    clip: gl.getExtension('EXT_clip_control'),
    anisotropic,
    maxAnisotropy: anisotropic ? gl.getParameter(anisotropic.MAX_TEXTURE_MAX_ANISOTROPY_EXT) : 1,
    maxSamples: gl.getParameter(gl.MAX_SAMPLES),
  };
}

/** Compiles all shaders at once and hands them out when they are ready. */
export class Programs {
  /** @param {WebGL2RenderingContext} gl @param {Record<string, {vertex: string, fragment: string}>} sources */
  constructor(gl, sources) {
    this.gl = gl;
    this.parallel = gl.getExtension('KHR_parallel_shader_compile');
    // Results are asked for only later: until then the driver may work on several at the same time.
    this.waiting = Object.entries(sources).map(([name, source]) => {
      const shaders = [[gl.VERTEX_SHADER, source.vertex], [gl.FRAGMENT_SHADER, source.fragment]].map(([stage, text]) => {
        const shader = gl.createShader(stage);
        gl.shaderSource(shader, text);
        gl.compileShader(shader);
        return shader;
      });
      const program = gl.createProgram();
      for (const shader of shaders) gl.attachShader(program, shader);
      gl.linkProgram(program);
      return { name, program, shaders };
    });
    this.total = this.waiting.length;
    /** @type {Map<string, {program: WebGLProgram, at: Record<string, WebGLUniformLocation | null>}>} */
    this.ready = new Map();
  }

  /** Take in what has been finished. @returns {number} share of programs that are ready, 0..1 */
  poll() {
    const { gl, parallel } = this;
    this.waiting = this.waiting.filter((item, i) => {
      // Without the extension asking blocks until the program is done: then only one per call, so the page stays alive.
      const done = parallel ? gl.getProgramParameter(item.program, parallel.COMPLETION_STATUS_KHR) : i === 0;
      if (done) this.#take(item);
      return !done;
    });
    return this.ready.size / this.total;
  }

  /** Wait for everything. */
  finish() {
    for (const item of this.waiting) this.#take(item);
    this.waiting = [];
    return this;
  }

  #take({ name, program, shaders }) {
    const { gl } = this;
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const logs = [gl.getProgramInfoLog(program), ...shaders.map((s) => gl.getShaderInfoLog(s))].filter(Boolean);
      throw new Error(`Shader "${name}" cannot be used:\n${logs.join('\n')}`);
    }
    for (const s of shaders) gl.deleteShader(s);
    gl.useProgram(program);
    for (const [sampler, unit] of Object.entries(UNITS)) {
      const location = gl.getUniformLocation(program, sampler);
      if (location) gl.uniform1i(location, unit);
    }
    const block = gl.getUniformBlockIndex(program, 'Frame');
    if (block !== INVALID_INDEX) gl.uniformBlockBinding(program, block, 0);
    this.ready.set(name, { program, at: Object.fromEntries(PLAIN_UNIFORMS.map((u) => [u, gl.getUniformLocation(program, u)])) });
  }

  /** Make a program current. @returns {Record<string, WebGLUniformLocation | null>} its uniform locations */
  use(name) {
    const item = this.ready.get(name);
    if (!item) throw new Error(`There is no program "${name}"`);
    this.gl.useProgram(item.program);
    return item.at;
  }
}

/** One copy: three matrix rows, then a colour. */
export const INSTANCE_STRIDE = 52;

/** Vertex and index buffer of one packed pass (src/stream/pack.js), optionally drawn many times from `instances`. */
export class Mesh {
  /** @param {WebGL2RenderingContext} gl @param {import('../stream/pack.js').PackedPass} packed @param {WebGLBuffer | null} [instances] */
  constructor(gl, packed, instances = null) {
    this.gl = gl;
    this.count = packed.indices.length;
    /** So many of the indices, the first ones, belong to what throws a shadow. */
    this.casts = packed.casts ?? this.count;
    /** @type {import('../stream/pack.js').Cells | null} */
    this.cells = packed.cells ?? null;
    this.type = packed.indices instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT;
    this.width = packed.indices.BYTES_PER_ELEMENT;
    this.bytes = packed.vertices.byteLength + packed.indices.byteLength + (packed.skin?.byteLength ?? 0);
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    this.vertices = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vertices);
    gl.bufferData(gl.ARRAY_BUFFER, packed.vertices, gl.STATIC_DRAW);
    const attribute = (location, size, type, normalized, stride, offset) => {
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, size, type, normalized, stride, offset);
    };
    attribute(0, 3, gl.FLOAT, false, STRIDE, 0);
    attribute(1, 4, gl.SHORT, true, STRIDE, 12); // three are meant, but Direct3D knows only two or four; the shader ignores the last
    attribute(2, 2, gl.UNSIGNED_BYTE, true, STRIDE, 18);
    attribute(3, 2, gl.FLOAT, false, STRIDE, 20);
    attribute(4, 4, gl.UNSIGNED_BYTE, true, STRIDE, 28);
    this.skin = packed.skin ? gl.createBuffer() : null;
    if (this.skin) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.skin);
      gl.bufferData(gl.ARRAY_BUFFER, packed.skin, gl.STATIC_DRAW);
      attribute(9, 4, gl.UNSIGNED_BYTE, true, SKIN_STRIDE, 0);
      attribute(10, 4, gl.UNSIGNED_BYTE, true, SKIN_STRIDE, 4);
    }
    this.copies = instances;
    /** The copy that is drawn first: WebGL can only be told by where the attributes begin. */
    this.first = 0;
    if (instances) {
      for (let i = 5; i <= 8; i++) {
        gl.enableVertexAttribArray(i);
        gl.vertexAttribDivisor(i, 1);
      }
      this.#startAt(0);
    }
    this.indices = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.indices);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, packed.indices, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
  }

  /** Its vertex array has to be bound. */
  #startAt(first) {
    const { gl } = this;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.copies);
    for (let row = 0; row < 3; row++) gl.vertexAttribPointer(5 + row, 4, gl.FLOAT, false, INSTANCE_STRIDE, first * INSTANCE_STRIDE + row * 16);
    gl.vertexAttribPointer(8, 4, gl.UNSIGNED_BYTE, true, INSTANCE_STRIDE, first * INSTANCE_STRIDE + 48);
    this.first = first;
  }

  /** @param {number} [count] of indices @param {number} [from] which of them comes first */
  draw(count = this.count, from = 0) {
    this.gl.bindVertexArray(this.vao);
    this.gl.drawElements(this.gl.TRIANGLES, count, this.type, from * this.width);
  }

  /** @param {number} copies how many @param {number} [count] of indices @param {number} [first] of the copies */
  drawCopies(copies, count = this.count, first = 0) {
    this.gl.bindVertexArray(this.vao);
    if (first !== this.first) this.#startAt(first);
    this.gl.drawElementsInstanced(this.gl.TRIANGLES, count, this.type, 0, copies);
  }

  dispose() {
    this.gl.deleteVertexArray(this.vao);
    this.gl.deleteBuffer(this.vertices);
    this.gl.deleteBuffer(this.indices);
    if (this.skin) this.gl.deleteBuffer(this.skin);
  }
}

/**
 * Texture of fixed size.
 * @param {WebGL2RenderingContext} gl
 * @param {{format: number, width: number, height: number, layers?: number, levels?: number, min?: number, mag?: number,
 *   wrap?: number, compare?: boolean, anisotropy?: number}} spec layers: makes it an array texture
 */
export function createTexture(gl, { format, width, height, layers = 0, levels = 1, min = gl.LINEAR, mag = gl.LINEAR, wrap = gl.CLAMP_TO_EDGE, compare = false, anisotropy = 1 }) {
  const texture = gl.createTexture();
  const target = layers ? gl.TEXTURE_2D_ARRAY : gl.TEXTURE_2D;
  gl.activeTexture(gl.TEXTURE0 + UNITS.u_source); // a unit that every pass binds anew
  gl.bindTexture(target, texture);
  if (layers) gl.texStorage3D(target, levels, format, width, height, layers);
  else gl.texStorage2D(target, levels, format, width, height);
  gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, min);
  gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, mag);
  gl.texParameteri(target, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(target, gl.TEXTURE_WRAP_T, wrap);
  if (compare) {
    gl.texParameteri(target, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(target, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
  }
  if (anisotropy > 1) {
    const ext = gl.getExtension('EXT_texture_filter_anisotropic');
    if (ext) gl.texParameterf(target, ext.TEXTURE_MAX_ANISOTROPY_EXT, anisotropy);
  }
  return texture;
}

export const mipLevels = (size) => Math.floor(Math.log2(size)) + 1;

/** Framebuffer from textures or renderbuffers. Throws when the driver does not accept the combination. */
export function createTarget(gl, { color = null, depth = null, samples = 0, width = 0, height = 0, colorFormat = null, depthFormat = null }) {
  const framebuffer = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
  const buffers = [];
  const attach = (point, texture, format) => {
    if (texture) gl.framebufferTexture2D(gl.FRAMEBUFFER, point, gl.TEXTURE_2D, texture, 0);
    else if (format) {
      const buffer = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, buffer);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, format, width, height);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, point, gl.RENDERBUFFER, buffer);
      buffers.push(buffer);
    }
  };
  attach(gl.COLOR_ATTACHMENT0, color, colorFormat);
  attach(gl.DEPTH_ATTACHMENT, depth, depthFormat);
  if (!color && !colorFormat) {
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
  }
  const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
  if (status !== gl.FRAMEBUFFER_COMPLETE) throw new Error(`The graphics driver refuses a render target (status ${status})`);
  return {
    framebuffer,
    dispose() {
      gl.deleteFramebuffer(framebuffer);
      for (const b of buffers) gl.deleteRenderbuffer(b);
    },
  };
}
