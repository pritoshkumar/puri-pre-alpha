// Minimal TrueType reader: cmap, metrics and glyf outlines. No DOM, Node or Three.js imports.
//
// Only what sign lettering needs. Anything unsupported throws, so that a sign can never silently lose glyphs.

/** @typedef {{x: number, y: number, on: boolean}} OutlinePoint */

export class Font {
  /**
   * @param {ArrayBuffer | Uint8Array} bytes whole .ttf or .ttc file
   * @param {number} [face] face index inside a collection
   */
  constructor(bytes, face = 0) {
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    this.view = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const v = this.view;
    let base = 0;
    if (this.tagAt(0) === 'ttcf') {
      if (face >= v.getUint32(8)) throw new Error(`Font: collection has no face ${face}`);
      base = v.getUint32(12 + face * 4);
    } else if (face !== 0) throw new Error('Font: not a collection');
    if (v.getUint32(base) !== 0x00010000) throw new Error('Font: only TrueType (glyf) outlines are supported');

    this.tables = new Map();
    for (let i = 0, n = v.getUint16(base + 4); i < n; i++) {
      const r = base + 12 + i * 16;
      this.tables.set(this.tagAt(r), { offset: v.getUint32(r + 8), length: v.getUint32(r + 12) });
    }
    const head = this.need('head');
    this.unitsPerEm = v.getUint16(head + 18);
    this.longLoca = v.getInt16(head + 50) === 1;
    this.numGlyphs = v.getUint16(this.need('maxp') + 4);
    const hhea = this.need('hhea');
    this.ascender = v.getInt16(hhea + 4);
    this.descender = v.getInt16(hhea + 6);
    this.numHMetrics = v.getUint16(hhea + 34);
    this.hmtx = this.need('hmtx');
    this.loca = this.need('loca');
    this.glyf = this.need('glyf');
    this.cmap = this.readCmap();
    this.outlines = new Map();
  }

  tagAt(o) {
    return String.fromCharCode(...[0, 1, 2, 3].map((i) => this.view.getUint8(o + i)));
  }

  need(tag) {
    const t = this.tables.get(tag);
    if (!t) throw new Error(`Font: missing table ${tag}`);
    return t.offset;
  }

  readCmap() {
    const v = this.view;
    const base = this.need('cmap');
    const found = {};
    for (let i = 0, n = v.getUint16(base + 2); i < n; i++) {
      const r = base + 4 + i * 8;
      const platform = v.getUint16(r);
      const encoding = v.getUint16(r + 2);
      const at = base + v.getUint32(r + 4);
      const unicode = platform === 0 || (platform === 3 && (encoding === 1 || encoding === 10));
      if (unicode) found[v.getUint16(at)] ??= at;
    }
    const map = new Map();
    if (found[12]) {
      const at = found[12];
      for (let i = 0, n = v.getUint32(at + 12); i < n; i++) {
        const g = at + 16 + i * 12;
        const first = v.getUint32(g);
        const last = v.getUint32(g + 4);
        for (let c = first; c <= last; c++) map.set(c, v.getUint32(g + 8) + c - first);
      }
    } else if (found[4]) {
      const at = found[4];
      const x2 = v.getUint16(at + 6);
      for (let s = 0; s < x2; s += 2) {
        const last = v.getUint16(at + 14 + s);
        const first = v.getUint16(at + 16 + x2 + s);
        const delta = v.getUint16(at + 16 + 2 * x2 + s);
        const roAt = at + 16 + 3 * x2 + s;
        const ro = v.getUint16(roAt);
        for (let c = first; c <= last && c !== 0xffff; c++) {
          let g = c;
          if (ro) {
            g = v.getUint16(roAt + ro + (c - first) * 2);
            if (g === 0) continue;
          }
          g = (g + delta) & 0xffff;
          if (g) map.set(c, g);
        }
      }
    } else throw new Error('Font: no Unicode cmap (format 4 or 12)');
    return map;
  }

  /** @returns {number} glyph id, 0 (.notdef, "tofu") when the font lacks the character */
  glyphFor(codePoint) {
    return this.cmap.get(codePoint) ?? 0;
  }

  advance(glyph) {
    return this.view.getUint16(this.hmtx + Math.min(glyph, this.numHMetrics - 1) * 4);
  }

  /**
   * Quadratic outline in font units, y up. Off-curve points are control points as stored in glyf.
   * @returns {OutlinePoint[][]}
   */
  contours(glyph, depth = 0) {
    const cached = this.outlines.get(glyph);
    if (cached) return cached;
    if (glyph >= this.numGlyphs) throw new Error(`Font: glyph ${glyph} out of range`);
    if (depth > 8) throw new Error('Font: composite glyph nesting too deep');
    const v = this.view;
    const loca = (i) => (this.longLoca ? v.getUint32(this.loca + i * 4) : v.getUint16(this.loca + i * 2) * 2);
    const start = loca(glyph);
    let out = [];
    if (loca(glyph + 1) > start) {
      const at = this.glyf + start;
      const count = v.getInt16(at);
      out = count >= 0 ? this.simple(at + 10, count) : this.composite(at + 10, depth);
    }
    this.outlines.set(glyph, out);
    return out;
  }

  simple(at, count) {
    const v = this.view;
    const ends = [];
    for (let i = 0; i < count; i++, at += 2) ends.push(v.getUint16(at));
    const total = count ? ends[count - 1] + 1 : 0;
    at += 2 + v.getUint16(at); // skip hinting instructions
    const flags = [];
    while (flags.length < total) {
      const f = v.getUint8(at++);
      flags.push(f);
      if (f & 8) for (let r = v.getUint8(at++); r > 0; r--) flags.push(f);
    }
    const axis = (short, same) => {
      const values = [];
      let value = 0;
      for (let i = 0; i < total; i++) {
        if (flags[i] & short) value += flags[i] & same ? v.getUint8(at++) : -v.getUint8(at++);
        else if (!(flags[i] & same)) {
          value += v.getInt16(at);
          at += 2;
        }
        values.push(value);
      }
      return values;
    };
    const xs = axis(2, 16);
    const ys = axis(4, 32);
    let from = 0;
    return ends.map((end) => {
      const ring = [];
      for (; from <= end; from++) ring.push({ x: xs[from], y: ys[from], on: (flags[from] & 1) === 1 });
      return ring;
    });
  }

  composite(at, depth) {
    const v = this.view;
    const out = [];
    let flags;
    do {
      flags = v.getUint16(at);
      const child = v.getUint16(at + 2);
      at += 4;
      if (!(flags & 2)) throw new Error('Font: point-matched composite glyphs are not supported');
      let dx;
      let dy;
      if (flags & 1) {
        dx = v.getInt16(at);
        dy = v.getInt16(at + 2);
        at += 4;
      } else {
        dx = v.getInt8(at);
        dy = v.getInt8(at + 1);
        at += 2;
      }
      let [a, b, c, d] = [1, 0, 0, 1];
      const f2 = () => v.getInt16((at += 2) - 2) / 16384;
      if (flags & 8) a = d = f2();
      else if (flags & 0x40) [a, d] = [f2(), f2()];
      else if (flags & 0x80) [a, b, c, d] = [f2(), f2(), f2(), f2()];
      if (flags & 0x800 && (a !== 1 || d !== 1 || b || c)) throw new Error('Font: scaled component offsets are not supported');
      for (const ring of this.contours(child, depth + 1)) {
        out.push(ring.map((p) => ({ x: a * p.x + c * p.y + dx, y: b * p.x + d * p.y + dy, on: p.on })));
      }
    } while (flags & 0x20);
    return out;
  }
}
