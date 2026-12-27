// Odia (Oriya) text shaping for fonts with the OpenType `ory2` script tag, plus plain left-to-right Latin.
//
// Follows Microsoft's "Developing OpenType Fonts for Odia Script" and the Indic shaper of HarfBuzz (hb-ot-shaper-indic: its
// position classes, the grammar of syllables, the search for the base), written anew in JavaScript: split text into
// syllables, find the base consonant, move the left-hand vowel sign and the reph, then let the font substitute conjuncts and
// attach marks. Checked against Windows' own engine (tests/signage/fixtures).
//
// HarfBuzz: Copyright 2010-2022 Google, Inc. and others, "Old MIT" licence, whole text in LICENSES/HarfBuzz-COPYING.txt.

import { Layout } from './otl.js';

// Character categories.
const C = 'C'; // consonant
const RA = 'R';
const V = 'V'; // independent vowel
const NUKTA = 'N';
const HALANT = 'H';
const ZWJ = 'J';
const ZWNJ = 'Z';
const M = 'M'; // dependent vowel sign
const SM = 'S'; // candrabindu, anusvara, visarga
const OTHER = 'X';

// Position classes in the order glyphs are arranged within a syllable.
const POS = Object.freeze({
  REPH: 1, PRE_MATRA: 2, PRE_C: 3, BASE: 4, AFTER_MAIN: 5, ABOVE: 6, BEFORE_SUB: 7, BELOW_C: 8, AFTER_SUB: 9,
  BEFORE_POST: 10, POST_C: 11, AFTER_POST: 12, SYLLABLE_MODIFIER: 13, END: 14,
});

const GLOBAL = 1;
const RPHF = 2;
const BLWF = 4;
const HALF = 8;
const PSTF = 16;
const ABVF = 32;

/** Canonical decompositions inside the Oriya block: two-part vowel signs and nukta letters. */
const DECOMPOSE = new Map([
  [0x0b48, [0x0b47, 0x0b56]],
  [0x0b4b, [0x0b47, 0x0b3e]],
  [0x0b4c, [0x0b47, 0x0b57]],
  [0x0b5c, [0x0b21, 0x0b3c]],
  [0x0b5d, [0x0b22, 0x0b3c]],
]);

const MATRA_POSITION = new Map([
  [0x0b3e, POS.AFTER_POST],
  [0x0b3f, POS.AFTER_MAIN],
  [0x0b40, POS.AFTER_POST],
  [0x0b41, POS.AFTER_SUB],
  [0x0b42, POS.AFTER_SUB],
  [0x0b43, POS.AFTER_SUB],
  [0x0b44, POS.AFTER_SUB],
  [0x0b47, POS.PRE_MATRA],
  [0x0b55, POS.AFTER_MAIN],
  [0x0b56, POS.AFTER_MAIN],
  [0x0b57, POS.AFTER_POST],
  [0x0b62, POS.AFTER_SUB],
  [0x0b63, POS.AFTER_SUB],
]);

export function category(c) {
  if (c === 0x200c) return ZWNJ;
  if (c === 0x200d) return ZWJ;
  if (c === 0x0b30) return RA;
  if ((c >= 0x0b15 && c <= 0x0b39) || (c >= 0x0b5c && c <= 0x0b5f) || c === 0x0b71) return C;
  if ((c >= 0x0b05 && c <= 0x0b14) || c === 0x0b60 || c === 0x0b61) return V;
  if (c === 0x0b3c) return NUKTA;
  if (c === 0x0b4d) return HALANT;
  if (MATRA_POSITION.has(c) || DECOMPOSE.has(c)) return M;
  if (c >= 0x0b01 && c <= 0x0b03) return SM;
  return OTHER;
}

export const isOdia = (c) => (c >= 0x0b00 && c <= 0x0b7f) || c === 0x0964 || c === 0x0965 || c === 0x200c || c === 0x200d;

const CN = '[CR]J?N?';
const HALANT_GROUP = '[JZ]?H(?:JN?)?';
const TAIL = '(?:[JZ]?SS?Z?)?';
const MATRAS = '(?:[JZ]?MN?H?)*';
const SYLLABLE = new RegExp(`(?:${CN}${HALANT_GROUP})*${CN}(?:${HALANT_GROUP}Z?|HZ|${MATRAS})${TAIL}|VN?(?:${HALANT_GROUP}${CN})*${MATRAS}${TAIL}|X`, 'y');

/**
 * Split decomposed code points into syllables. Marks without a letter to sit on (typically the sign of a string that was
 * cut, reversed or badly escaped) are rejected rather than drawn with a dotted circle.
 * @returns {Array<[start: number, end: number]>}
 */
export function syllables(codePoints) {
  const cats = codePoints.map(category).join('');
  const out = [];
  let i = 0;
  while (i < cats.length) {
    SYLLABLE.lastIndex = i;
    const m = SYLLABLE.exec(cats);
    if (!m) throw new Error(`Odia text is malformed: U+${codePoints[i].toString(16).padStart(4, '0').toUpperCase()} at ${i} has no letter to attach to`);
    out.push([i, i + m[0].length]);
    i += m[0].length;
  }
  return out;
}

const newGlyph = (g, cp, cluster, syl) => ({
  g, cp, cluster, syl, cat: category(cp), pos: POS.END, mask: GLOBAL,
  ligId: 0, ligComp: 0, comps: 1, ligated: false, xa: 0, dx: 0, dy: 0,
});

export class Shaper {
  /** @param {import('./sfnt.js').Font} font */
  constructor(font) {
    this.font = font;
    this.layout = new Layout(font);
    this.odia = {
      gsub: this.layout.features('GSUB', ['ory2']),
      gpos: this.layout.features('GPOS', ['ory2', 'DFLT']),
    };
    this.latin = {
      gsub: this.layout.features('GSUB', ['latn', 'DFLT']),
      gpos: this.layout.features('GPOS', ['latn', 'DFLT']),
    };
    this.positions = new Map();
    /** Lines that were shaped before: whoever fits a text into a room asks for the same one several times. */
    this.known = new Map();
  }

  /**
   * Shape one line of text, in logical order, any mix of Odia and Latin.
   * @returns {ReadonlyArray<Readonly<{g: number, cluster: number, x: number, y: number, xa: number}>>} pen positions in font units
   */
  shape(text) {
    if (!this.known.has(text)) this.known.set(text, Object.freeze(this.#shape(text).map(Object.freeze)));
    return this.known.get(text);
  }

  #shape(text) {
    const cps = [...text].map((s) => s.codePointAt(0));
    const out = [];
    let pen = 0;
    for (let i = 0; i < cps.length; ) {
      const odia = isOdia(cps[i]);
      let j = i + 1;
      while (j < cps.length && (isOdia(cps[j]) === odia || (odia && cps[j] === 0x20))) j++;
      const run = cps.slice(i, j).map((cp, k) => ({ cp, cluster: i + k }));
      const buf = odia ? this.shapeOdia(run) : this.shapeLatin(run);
      for (const x of buf) {
        out.push({ g: x.g, cluster: x.cluster, x: pen + x.dx, y: x.dy, xa: x.xa });
        pen += x.xa;
      }
      i = j;
    }
    return out;
  }

  /** Characters of `text` that the font cannot draw ("tofu"). */
  missing(text) {
    return [...new Set(text)].filter((s) => {
      const c = s.codePointAt(0);
      return c !== 0x200c && c !== 0x200d && this.font.glyphFor(c) === 0;
    });
  }

  glyph(cp) {
    const g = this.font.glyphFor(cp);
    if (g === 0 && cp !== 0x200c && cp !== 0x200d) {
      throw new Error(`Font has no glyph for U+${cp.toString(16).padStart(4, '0').toUpperCase()}`);
    }
    return g;
  }

  place(buf, features, wanted) {
    for (const x of buf) x.xa = this.font.advance(x.g);
    const lookups = new Set(wanted.flatMap((tag) => features.get(tag) ?? []));
    for (const l of [...lookups].sort((a, b) => a - b)) this.layout.apply(buf, 'GPOS', l);
    this.layout.finish(buf);
    return buf;
  }

  shapeLatin(run) {
    const buf = run.map(({ cp, cluster }, i) => newGlyph(this.glyph(cp), cp, cluster, i));
    const { features } = this.latin.gsub;
    const lookups = new Set(['ccmp', 'locl', 'rlig', 'calt'].flatMap((tag) => features.get(tag) ?? []));
    for (const l of [...lookups].sort((a, b) => a - b)) this.layout.apply(buf, 'GSUB', l);
    return this.place(buf, this.latin.gpos.features, ['kern', 'mark', 'mkmk']);
  }

  shapeOdia(run) {
    const { script, features } = this.odia.gsub;
    if (script === null) throw new Error('Font has no ory2 shaping rules; it cannot set Odia correctly');
    for (const tag of ['pref', 'init']) if (features.has(tag)) throw new Error(`Font uses the ${tag} feature, which this shaper does not implement`);

    const chars = run.flatMap(({ cp, cluster }) => (DECOMPOSE.get(cp) ?? [cp]).map((c) => ({ cp: c, cluster })));
    const spans = syllables(chars.map((c) => c.cp));
    let buf = [];
    const stage = (tag, mask) => {
      for (const l of [...(features.get(tag) ?? [])].sort((a, b) => a - b)) this.layout.apply(buf, 'GSUB', l, { mask, perSyllable: true });
    };
    spans.forEach(([a, b], syl) => {
      const part = chars.slice(a, b).map(({ cp, cluster }) => newGlyph(this.glyph(cp), cp, cluster, syl));
      buf.push(...(part[0].cat === OTHER ? part : this.arrange(part)));
    });

    for (const tag of ['locl', 'ccmp', 'nukt', 'akhn']) stage(tag, GLOBAL);
    stage('rphf', RPHF);
    stage('rkrf', GLOBAL);
    stage('blwf', BLWF);
    stage('abvf', ABVF);
    stage('half', HALF);
    stage('pstf', PSTF);
    stage('vatu', GLOBAL);
    stage('cjct', GLOBAL);

    buf = spans.flatMap((_, syl) => this.settle(buf.filter((x) => x.syl === syl)));
    const last = new Set(['pres', 'abvs', 'blws', 'psts', 'haln', 'calt', 'clig', 'rlig'].flatMap((tag) => features.get(tag) ?? []));
    for (const l of [...last].sort((a, b) => a - b)) this.layout.apply(buf, 'GSUB', l, { perSyllable: true });

    buf = buf.filter((x) => !((x.cat === ZWJ || x.cat === ZWNJ) && !x.ligated));
    return this.place(buf, this.odia.gpos.features, ['kern', 'dist', 'abvm', 'blwm', 'mark', 'mkmk']);
  }

  /** Does the font give this consonant a below-base or post-base form after a halant? */
  consonantPosition(glyph) {
    let p = this.positions.get(glyph);
    if (p === undefined) {
      const h = this.font.glyphFor(0x0b4d);
      const has = (tag) =>
        (this.odia.gsub.features.get(tag) ?? []).some(
          (l) => this.layout.wouldSubstitute(l, [h, glyph]) || this.layout.wouldSubstitute(l, [glyph, h]),
        );
      p = has('blwf') || has('vatu') ? POS.BELOW_C : has('pstf') ? POS.POST_C : POS.BASE;
      this.positions.set(glyph, p);
    }
    return p;
  }

  /** Initial reordering of one syllable: classify every glyph, sort by position class, hand out feature masks. */
  arrange(s) {
    const isConsonant = (x) => x.cat === C || x.cat === RA || x.cat === V;
    const isJoiner = (x) => x?.cat === ZWJ || x?.cat === ZWNJ;
    s.forEach((x, i) => {
      // A dotted consonant has no subjoined form of its own; it must not inherit that of the plain letter.
      if (x.cat === C || x.cat === RA) x.pos = s[i + 1]?.cat === NUKTA ? POS.BASE : this.consonantPosition(x.g);
      else if (x.cat === V) x.pos = POS.BASE;
      else if (x.cat === M) x.pos = MATRA_POSITION.get(x.cp);
      else if (x.cat === SM) x.pos = x.cp === 0x0b01 ? POS.BEFORE_SUB : POS.SYLLABLE_MODIFIER;
    });

    // A leading Ra + halant becomes a reph if the font has one.
    let from = 0;
    let base = s.length;
    let reph =
      s.length >= 3 && s[0].cat === RA && s[1].cat === HALANT && !isJoiner(s[2]) &&
      (this.odia.gsub.features.get('rphf') ?? []).some((l) => this.layout.wouldSubstitute(l, [s[0].g, s[1].g]));
    if (reph) {
      from = 2;
      base = 0;
    }

    // The base is the last consonant that has no below-base or post-base form.
    let seenBelow = false;
    for (let i = s.length - 1; i >= from; i--) {
      if (isConsonant(s[i])) {
        base = i;
        if (s[i].pos !== POS.BELOW_C && (s[i].pos !== POS.POST_C || seenBelow)) break;
        if (s[i].pos === POS.BELOW_C) seenBelow = true;
      } else if (i > 0 && s[i].cat === ZWJ && s[i - 1].cat === HALANT) break;
    }
    if (reph && base === 0) reph = false;

    for (let i = 0; i < base; i++) s[i].pos = Math.min(POS.PRE_C, s[i].pos);
    if (base < s.length) s[base].pos = POS.BASE;
    if (reph) s[0].pos = POS.REPH;

    // Halants, nuktas and joiners travel with whatever precedes them.
    let lastPos = 0;
    for (let i = 0; i < s.length; i++) {
      const x = s[i];
      if (isJoiner(x) || x.cat === NUKTA || x.cat === HALANT) {
        x.pos = lastPos;
        if (x.cat === HALANT && x.pos === POS.PRE_MATRA) {
          for (let j = i; j > 0; j--) {
            if (s[j - 1].pos !== POS.PRE_MATRA) {
              x.pos = s[j - 1].pos;
              break;
            }
          }
        }
      } else if (x.pos !== POS.SYLLABLE_MODIFIER) lastPos = x.pos;
    }
    // After the base, a halant belongs to the consonant that follows it (a nukta stays with its own letter).
    let last = base;
    for (let i = base + 1; i < s.length; i++) {
      if (isConsonant(s[i])) {
        for (let j = last + 1; j < i; j++) if (s[j].cat !== NUKTA && s[j].pos < POS.SYLLABLE_MODIFIER) s[j].pos = s[i].pos;
        last = i;
      } else if (s[i].cat === M) last = i;
    }

    const sorted = s.map((x, i) => [x, i]).sort(([a, i], [b, j]) => a.pos - b.pos || i - j).map(([x]) => x);
    base = sorted.findIndex((x) => x.pos === POS.BASE);
    if (base < 0) base = sorted.length;
    sorted.forEach((x, i) => {
      if (x.pos === POS.REPH) x.mask |= RPHF;
      else if (i < base) x.mask |= HALF | BLWF;
      else if (i > base) x.mask |= BLWF | ABVF | PSTF;
    });
    // ZWNJ asks for a visible halant instead of a half form.
    sorted.forEach((x, i) => {
      if (x.cat !== ZWNJ) return;
      for (let j = i - 1; j >= 0; j--) {
        sorted[j].mask &= ~HALF;
        if (isConsonant(sorted[j])) break;
      }
    });
    return sorted;
  }

  /** Final reordering, after the font has formed conjuncts: place the left vowel sign and the reph. */
  settle(s) {
    if (s.length < 2 || s[0].cat === OTHER) return s;
    const isHalant = (x) => x.cat === HALANT && !x.ligated;
    let base = s.findIndex((x) => x.pos >= POS.BASE);
    if (base < 0) base = s.length;
    else if (base > 0 && s[base].pos > POS.BASE) base--;
    if (base === s.length && base > 0 && s[base - 1].cat === ZWJ) base--;
    if (base < s.length) while (base > 0 && !s[base].ligated && (s[base].cat === NUKTA || s[base].cat === HALANT)) base--;

    const move = (from, to) => s.splice(to, 0, s.splice(from, 1)[0]);

    if (base > 0) {
      // The left vowel sign stands after the last visible halant before the base, else at the very start.
      let to = base === s.length ? base - 2 : base - 1;
      while (to > 0 && !(s[to].cat === M && !s[to].ligated) && !isHalant(s[to])) to--;
      if (to > 0 && isHalant(s[to]) && s[to].pos !== POS.PRE_MATRA) {
        if (s[to + 1]?.cat === ZWNJ) to++;
        for (let i = to; i > 0; i--) {
          if (s[i - 1].pos !== POS.PRE_MATRA) continue;
          if (i - 1 < base && base <= to) base--;
          move(i - 1, to);
          to--;
        }
      }
    }

    if (s[0].pos === POS.REPH && s[0].ligated) {
      let to = 1;
      while (to < base && !isHalant(s[to])) to++;
      if (to < base) {
        if (to + 1 < base && (s[to + 1].cat === ZWJ || s[to + 1].cat === ZWNJ)) to++;
      } else {
        to = Math.min(base, s.length - 1);
        while (to + 1 < s.length && s[to + 1].pos <= POS.AFTER_MAIN) to++;
      }
      move(0, to);
    }
    return s;
  }
}
