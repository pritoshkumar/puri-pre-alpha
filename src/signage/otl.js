// OpenType layout: applies GSUB and GPOS lookups to a glyph buffer. Script-independent; odia.js decides what to apply.
//
// Supported: GSUB 1, 2, 4, 5, 6, 7 and GPOS 1, 2, 4, 5, 6, 7, 8, 9. Any other lookup type throws when it is reached,
// because skipping it would produce wrong lettering without a trace.
//
// How ligatures remember their parts, so that marks find them again (ligate), follows HarfBuzz (hb-ot-layout-gsubgpos):
// Copyright 2010-2022 Google, Inc. and others, "Old MIT" licence, whole text in LICENSES/HarfBuzz-COPYING.txt.

/**
 * @typedef {object} Glyph
 * @property {number} g        glyph id
 * @property {number} cluster  index of the first source code point it came from
 * @property {number} syl      syllable number
 * @property {number} mask     feature bits
 * @property {number} ligId    id shared by a ligature and the marks that belong to it (0: none)
 * @property {number} ligComp  for marks: 1-based ligature component they sit on
 * @property {number} comps    for ligatures: number of components
 * @property {boolean} ligated
 * @property {number} xa       advance
 * @property {number} dx       placement offset
 * @property {number} dy
 */

const IGNORE_BASE = 2;
const IGNORE_LIGATURE = 4;
const IGNORE_MARK = 8;
const USE_FILTER_SET = 16;
const CLASS_BASE = 1;
const CLASS_LIGATURE = 2;
const CLASS_MARK = 3;

export class Layout {
  /** @param {import('./sfnt.js').Font} font */
  constructor(font) {
    this.font = font;
    this.v = font.view;
    this.coverages = new Map();
    this.classDefs = new Map();
    this.lookups = new Map();
    this.nextLigId = 1;
    const gdef = font.tables.get('GDEF')?.offset;
    this.glyphClass = () => 0;
    this.markClass = () => 0;
    this.filterSets = 0;
    if (gdef !== undefined) {
      const o = (at) => this.v.getUint16(gdef + at);
      if (o(4)) this.glyphClass = this.classDef(gdef + o(4));
      if (o(10)) this.markClass = this.classDef(gdef + o(10));
      if (o(2) >= 2 && o(12)) this.filterSets = gdef + o(12);
    }
  }

  // --- table access -----------------------------------------------------------------------------------------

  u16(at) {
    return this.v.getUint16(at);
  }

  /** @returns {(g: number) => number} coverage index or -1 */
  coverage(at) {
    let f = this.coverages.get(at);
    if (!f) {
      const map = new Map();
      const n = this.u16(at + 2);
      if (this.u16(at) === 1) for (let i = 0; i < n; i++) map.set(this.u16(at + 4 + i * 2), i);
      else {
        for (let i = 0; i < n; i++) {
          const r = at + 4 + i * 6;
          const first = this.u16(r);
          for (let g = first; g <= this.u16(r + 2); g++) map.set(g, this.u16(r + 4) + g - first);
        }
      }
      f = (g) => map.get(g) ?? -1;
      this.coverages.set(at, f);
    }
    return f;
  }

  classDef(at) {
    let f = this.classDefs.get(at);
    if (!f) {
      const map = new Map();
      if (this.u16(at) === 1) {
        const first = this.u16(at + 2);
        for (let i = 0, n = this.u16(at + 4); i < n; i++) map.set(first + i, this.u16(at + 6 + i * 2));
      } else {
        for (let i = 0, n = this.u16(at + 2); i < n; i++) {
          const r = at + 4 + i * 6;
          for (let g = this.u16(r); g <= this.u16(r + 2); g++) map.set(g, this.u16(r + 4));
        }
      }
      f = (g) => map.get(g) ?? 0;
      this.classDefs.set(at, f);
    }
    return f;
  }

  /**
   * Lookup indices per feature for the first script tag the font has (default language system).
   * @param {'GSUB' | 'GPOS'} table
   * @param {string[]} scripts in order of preference
   * @returns {{script: string | null, features: Map<string, number[]>}}
   */
  features(table, scripts) {
    const base = this.font.tables.get(table)?.offset;
    const features = new Map();
    if (base === undefined) return { script: null, features };
    const list = base + this.u16(base + 4);
    const byTag = new Map();
    for (let i = 0, n = this.u16(list); i < n; i++) {
      byTag.set(this.font.tagAt(list + 2 + i * 6), list + this.u16(list + 6 + i * 6));
    }
    const script = scripts.find((s) => byTag.has(s)) ?? null;
    if (script === null) return { script, features };
    const s = byTag.get(script);
    if (!this.u16(s)) return { script, features };
    const lang = s + this.u16(s);
    const featureList = base + this.u16(base + 6);
    const add = (i) => {
      const r = featureList + 2 + i * 6;
      const f = featureList + this.u16(r + 4);
      const lookups = features.get(this.font.tagAt(r)) ?? [];
      for (let k = 0, n = this.u16(f + 2); k < n; k++) lookups.push(this.u16(f + 4 + k * 2));
      features.set(this.font.tagAt(r), lookups);
    };
    if (this.u16(lang + 2) !== 0xffff) add(this.u16(lang + 2));
    for (let i = 0, n = this.u16(lang + 4); i < n; i++) add(this.u16(lang + 6 + i * 2));
    return { script, features };
  }

  lookup(table, index) {
    const key = table + index;
    let l = this.lookups.get(key);
    if (!l) {
      const base = this.font.tables.get(table).offset;
      const list = base + this.u16(base + 8);
      const at = list + this.u16(list + 2 + index * 2);
      let type = this.u16(at);
      const flag = this.u16(at + 2);
      const n = this.u16(at + 4);
      const extension = table === 'GSUB' ? 7 : 9;
      const subtables = [];
      for (let i = 0; i < n; i++) {
        let s = at + this.u16(at + 6 + i * 2);
        if (this.u16(at) === extension) {
          type = this.u16(s + 2);
          s += this.v.getUint32(s + 4);
        }
        subtables.push(s);
      }
      let filter = null;
      if (flag & USE_FILTER_SET) {
        const set = this.u16(at + 6 + n * 2);
        filter = this.coverage(this.filterSets + this.v.getUint32(this.filterSets + 4 + set * 4));
      }
      this.lookups.set(key, (l = { table, index, type, flag, subtables, filter }));
    }
    return l;
  }

  // --- glyph skipping ---------------------------------------------------------------------------------------

  ignored(g, lookup, flag = lookup.flag) {
    const c = this.glyphClass(g);
    if (c === CLASS_BASE) return (flag & IGNORE_BASE) !== 0;
    if (c === CLASS_LIGATURE) return (flag & IGNORE_LIGATURE) !== 0;
    if (c !== CLASS_MARK) return false;
    if (flag & IGNORE_MARK) return true;
    if (flag & USE_FILTER_SET) return lookup.filter(g) < 0;
    return flag >> 8 !== 0 && this.markClass(g) !== flag >> 8;
  }

  /** Next glyph the lookup can see from i in direction step, or -1; stays inside the syllable when run.syl is set. */
  seek(run, i, step, lookup) {
    const { buf } = run;
    for (let j = i + step; j >= 0 && j < buf.length; j += step) {
      if (run.perSyllable && buf[j].syl !== run.syl) return -1;
      if (!this.ignored(buf[j].g, lookup)) return j;
    }
    return -1;
  }

  // --- driver -----------------------------------------------------------------------------------------------

  /**
   * Apply one lookup across the buffer.
   * @param {Glyph[]} buf mutated in place
   * @param {{mask?: number, perSyllable?: boolean}} [opts] mask: only glyphs carrying one of these bits take part
   */
  apply(buf, table, index, opts = {}) {
    const lookup = this.lookup(table, index);
    const run = { buf, mask: opts.mask ?? ~0, perSyllable: opts.perSyllable ?? false, syl: 0, depth: 0 };
    for (let i = 0; i < buf.length; ) {
      run.syl = buf[i].syl;
      const next = buf[i].mask & run.mask && !this.ignored(buf[i].g, lookup) ? this.applyAt(run, lookup, i) : -1;
      i = next > i ? next : i + 1;
    }
  }

  /** @returns {number} index after the consumed glyphs, or -1 if nothing matched */
  applyAt(run, lookup, i) {
    if (run.depth > 6) throw new Error('Layout: contextual lookups nested too deeply');
    for (const s of lookup.subtables) {
      const next = lookup.table === 'GSUB' ? this.substitute(run, lookup, s, i) : this.position(run, lookup, s, i);
      if (next >= 0) return next;
    }
    return -1;
  }

  // --- GSUB -------------------------------------------------------------------------------------------------

  substitute(run, lookup, s, i) {
    const { buf } = run;
    const glyph = buf[i];
    if (lookup.type === 5 || lookup.type === 6) return this.context(run, lookup, s, i, lookup.type === 6);
    if (![1, 2, 4].includes(lookup.type)) throw new Error(`Layout: GSUB lookup type ${lookup.type} is not supported`);
    const c = this.coverage(s + this.u16(s + 2))(glyph.g);
    if (c < 0) return -1;
    if (lookup.type === 1) {
      glyph.g = this.u16(s) === 1 ? (glyph.g + this.u16(s + 4)) & 0xffff : this.u16(s + 6 + c * 2);
      return i + 1;
    }
    if (lookup.type === 2) {
      const seq = s + this.u16(s + 6 + c * 2);
      const n = this.u16(seq);
      const copies = Array.from({ length: n }, (_, k) => ({ ...glyph, g: this.u16(seq + 2 + k * 2), ligated: false }));
      buf.splice(i, 1, ...copies);
      return i + n;
    }
    const set = s + this.u16(s + 6 + c * 2);
    for (let k = 0, n = this.u16(set); k < n; k++) {
      const lig = set + this.u16(set + 2 + k * 2);
      const at = this.matchInput(run, lookup, i, this.u16(lig + 2), (g, m) => g === this.u16(lig + 2 + m * 2));
      if (at) {
        this.ligate(buf, at, this.u16(lig));
        return i + 1 + (at[at.length - 1] - i - (at.length - 1));
      }
    }
    return -1;
  }

  /** Positions of `count` consecutive visible glyphs starting at i, or null. */
  matchInput(run, lookup, i, count, test) {
    const at = [i];
    for (let m = 1; m < count; m++) {
      const j = this.seek(run, at[m - 1], 1, lookup);
      if (j < 0 || !(run.buf[j].mask & run.mask) || !test(run.buf[j].g, m)) return null;
      at.push(j);
    }
    return at;
  }

  /** Merge the glyphs at positions `at`; marks caught in between are kept and remember their component. */
  ligate(buf, at, ligature) {
    const first = buf[at[0]];
    const rest = at.slice(1).map((j) => buf[j]);
    const allMarks = rest.every((x) => this.glyphClass(x.g) === CLASS_MARK);
    const firstClass = this.glyphClass(first.g);
    const isLigature = rest.length > 0 && !(allMarks && (firstClass === CLASS_MARK || firstClass === CLASS_BASE));
    const id = isLigature ? this.nextLigId++ : 0;
    let lastId = first.ligId;
    let lastComps = first.comps;
    let soFar = lastComps;
    const total = [first, ...rest].reduce((n, x) => n + x.comps, 0);
    const adopt = (mark) => {
      mark.ligComp = soFar - lastComps + Math.min(mark.ligComp || lastComps, lastComps);
      mark.ligId = id;
    };
    for (let k = 1; k < at.length; k++) {
      if (isLigature) for (let j = at[k - 1] + 1; j < at[k]; j++) adopt(buf[j]);
      const x = buf[at[k]];
      lastId = x.ligId;
      lastComps = x.comps;
      soFar += lastComps;
    }
    if (isLigature && lastId) {
      for (let j = at[at.length - 1] + 1; j < buf.length && buf[j].ligId === lastId && buf[j].ligComp; j++) adopt(buf[j]);
    }
    first.g = ligature;
    first.cluster = Math.min(first.cluster, ...rest.map((x) => x.cluster));
    first.ligated = true;
    if (isLigature) {
      first.ligId = id;
      first.ligComp = 0;
      first.comps = total;
    }
    for (let k = at.length - 1; k > 0; k--) buf.splice(at[k], 1);
  }

  // --- contextual lookups (shared by GSUB 5/6 and GPOS 7/8) ---------------------------------------------------

  /**
   * Iterate the rules of a contextual subtable that could start with glyph g.
   * Each rule is {back, input, ahead: test functions, records: offset, count}.
   */
  *rules(s, g, chained) {
    const u = (at) => this.u16(at);
    const format = u(s);
    if (format === 3) {
      let at = s + 2;
      const read = () => {
        const n = u(at);
        const tests = Array.from({ length: n }, (_, k) => this.coverage(s + u(at + 2 + k * 2))).map((c) => (x) => c(x) >= 0);
        at += 2 + n * 2;
        return tests;
      };
      if (chained) {
        const [back, input, ahead] = [read(), read(), read()];
        if (input[0](g)) yield { back, input, ahead, records: at + 2, count: u(at) };
      } else {
        const n = u(s + 2);
        const input = Array.from({ length: n }, (_, k) => this.coverage(s + u(s + 6 + k * 2))).map((c) => (x) => c(x) >= 0);
        if (input[0](g)) yield { back: [], input, ahead: [], records: s + 6 + n * 2, count: u(s + 4) };
      }
      return;
    }
    const c = this.coverage(s + u(s + 2))(g);
    if (c < 0) return;
    const identity = (x) => x;
    let classes = [identity, identity, identity];
    let setAt = 4;
    let set = c;
    if (format === 2) {
      if (chained) {
        classes = [4, 6, 8].map((o) => (u(s + o) ? this.classDef(s + u(s + o)) : () => 0));
        setAt = 10;
      } else {
        classes[1] = this.classDef(s + u(s + 4));
        setAt = 6;
      }
      set = classes[1](g);
    }
    if (set >= u(s + setAt) || !u(s + setAt + 2 + set * 2)) return;
    const rules = s + u(s + setAt + 2 + set * 2);
    for (let k = 0, n = u(rules); k < n; k++) {
      let at = rules + u(rules + 2 + k * 2);
      const values = (count, classify) => {
        const tests = [];
        for (let m = 0; m < count; m++, at += 2) {
          const want = u(at);
          tests.push((x) => classify(x) === want);
        }
        return tests;
      };
      if (chained) {
        const back = values(u((at += 2) - 2), classes[0]);
        const input = [() => true, ...values(u((at += 2) - 2) - 1, classes[1])];
        const ahead = values(u((at += 2) - 2), classes[2]);
        yield { back, input, ahead, records: at + 2, count: u(at) };
      } else {
        const glyphCount = u(at);
        const count = u(at + 2);
        at += 4;
        const input = [() => true, ...values(glyphCount - 1, classes[1])];
        yield { back: [], input, ahead: [], records: at, count };
      }
    }
  }

  context(run, lookup, s, i, chained) {
    const { buf } = run;
    for (const rule of this.rules(s, buf[i].g, chained)) {
      const at = this.matchInput(run, lookup, i, rule.input.length, (g, m) => rule.input[m](g));
      if (!at) continue;
      const along = (from, step, tests) => {
        let j = from;
        return tests.every((test) => (j = this.seek(run, j, step, lookup)) >= 0 && test(buf[j].g));
      };
      if (!along(i, -1, rule.back) || !along(at[at.length - 1], 1, rule.ahead)) continue;

      let end = at[at.length - 1] + 1;
      run.depth++;
      for (let k = 0; k < rule.count; k++) {
        const seq = this.u16(rule.records + k * 4);
        if (seq >= at.length) continue;
        const nested = this.lookup(lookup.table, this.u16(rule.records + k * 4 + 2));
        const before = buf.length;
        if (!this.ignored(buf[at[seq]].g, nested)) this.applyAt(run, nested, at[seq]);
        const delta = buf.length - before;
        if (!delta) continue;
        end = Math.max(end + delta, at[seq]);
        if (delta > 0) at.splice(seq + 1, 0, ...Array.from({ length: delta }, (_, m) => at[seq] + 1 + m));
        else at.splice(seq + 1, -delta);
        for (let m = seq + 1 + Math.max(delta, 0); m < at.length; m++) at[m] += delta;
      }
      run.depth--;
      return Math.max(end, i + 1);
    }
    return -1;
  }

  /** Would this GSUB lookup replace exactly this glyph sequence, seen without any context? */
  wouldSubstitute(index, glyphs) {
    const lookup = this.lookup('GSUB', index);
    return lookup.subtables.some((s) => {
      if (lookup.type === 5 || lookup.type === 6) {
        for (const r of this.rules(s, glyphs[0], lookup.type === 6)) {
          if (!r.back.length && !r.ahead.length && r.input.length === glyphs.length && r.input.every((t, m) => t(glyphs[m]))) return true;
        }
        return false;
      }
      const c = this.coverage(s + this.u16(s + 2))(glyphs[0]);
      if (c < 0) return false;
      if (lookup.type !== 4) return glyphs.length === 1;
      const set = s + this.u16(s + 6 + c * 2);
      for (let k = 0, n = this.u16(set); k < n; k++) {
        const lig = set + this.u16(set + 2 + k * 2);
        if (this.u16(lig + 2) === glyphs.length && glyphs.every((g, m) => m === 0 || g === this.u16(lig + 2 + m * 2))) return true;
      }
      return false;
    });
  }

  // --- GPOS -------------------------------------------------------------------------------------------------

  /** Add a ValueRecord to a glyph. */
  adjust(glyph, at, format) {
    const take = (bit) => {
      if (!(format & bit)) return 0;
      at += 2;
      return this.v.getInt16(at - 2);
    };
    glyph.dx += take(1);
    glyph.dy += take(2);
    glyph.xa += take(4);
  }

  anchor(at) {
    return [this.v.getInt16(at + 2), this.v.getInt16(at + 4)];
  }

  /** Record that glyph i hangs on glyph j; resolved by finish() once every advance is final. */
  attach(buf, i, j, markAnchor, baseAnchor) {
    buf[i].dx = baseAnchor[0] - markAnchor[0];
    buf[i].dy = baseAnchor[1] - markAnchor[1];
    buf[i].attachedTo = j;
  }

  /** Turn anchor offsets into pen offsets. Call once, after the last GPOS lookup. */
  finish(buf) {
    buf.forEach((glyph, i) => {
      const j = glyph.attachedTo ?? -1;
      if (j < 0) return;
      glyph.dx += buf[j].dx;
      glyph.dy += buf[j].dy;
      for (let k = j; k < i; k++) glyph.dx -= buf[k].xa;
    });
  }

  position(run, lookup, s, i) {
    const { buf } = run;
    const glyph = buf[i];
    const u = (at) => this.u16(at);
    const size = (format) => 2 * [...format.toString(2)].filter((b) => b === '1').length;
    if (lookup.type === 7 || lookup.type === 8) return this.context(run, lookup, s, i, lookup.type === 8);
    if (![1, 2, 4, 5, 6].includes(lookup.type)) throw new Error(`Layout: GPOS lookup type ${lookup.type} is not supported`);
    const c = this.coverage(s + u(s + 2))(glyph.g);
    if (c < 0) return -1;

    if (lookup.type === 1) {
      const format = u(s + 4);
      this.adjust(glyph, u(s) === 1 ? s + 6 : s + 8 + c * size(format), format);
      return i + 1;
    }

    if (lookup.type === 2) {
      const j = this.seek(run, i, 1, lookup);
      if (j < 0) return -1;
      const [f1, f2] = [u(s + 4), u(s + 6)];
      let at = -1;
      if (u(s) === 1) {
        const set = s + u(s + 10 + c * 2);
        const stride = 2 + size(f1) + size(f2);
        for (let k = 0, n = u(set); k < n; k++) if (u(set + 2 + k * stride) === buf[j].g) at = set + 4 + k * stride;
        if (at < 0) return -1;
      } else {
        const c1 = this.classDef(s + u(s + 8))(glyph.g);
        const c2 = this.classDef(s + u(s + 10))(buf[j].g);
        at = s + 16 + (c1 * u(s + 14) + c2) * (size(f1) + size(f2));
      }
      this.adjust(glyph, at, f1);
      this.adjust(buf[j], at + size(f1), f2);
      return f2 ? j + 1 : j;
    }

    // Mark attachment: 4 to base, 5 to ligature, 6 to mark.
    let j = i - 1;
    if (lookup.type === 6) {
      while (j >= 0 && this.ignored(buf[j].g, lookup)) j--;
      if (j < 0 || this.glyphClass(buf[j].g) !== CLASS_MARK) return -1;
      const [a, b] = [glyph, buf[j]];
      const together = a.ligId === b.ligId ? a.ligId === 0 || a.ligComp === b.ligComp : (a.ligId > 0 && !a.ligComp) || (b.ligId > 0 && !b.ligComp);
      if (!together) return -1;
    } else {
      while (j >= 0 && this.glyphClass(buf[j].g) === CLASS_MARK) j--;
      if (j < 0) return -1;
    }
    const target = this.coverage(s + u(s + 4))(buf[j].g);
    if (target < 0) return -1;
    const classes = u(s + 6);
    const marks = s + u(s + 8);
    const markClass = u(marks + 2 + c * 4);
    const markAnchor = this.anchor(marks + u(marks + 4 + c * 4));
    let table = s + u(s + 10);
    let row = target;
    if (lookup.type === 5) {
      table += u(table + 2 + target * 2);
      const comps = u(table);
      const own = glyph.ligId && glyph.ligId === buf[j].ligId && glyph.ligComp ? Math.min(glyph.ligComp, comps) : comps;
      row = own - 1;
    }
    const anchorAt = u(table + 2 + (row * classes + markClass) * 2);
    if (!anchorAt) return -1;
    this.attach(buf, i, j, markAnchor, this.anchor(table + anchorAt));
    return i + 1;
  }
}
