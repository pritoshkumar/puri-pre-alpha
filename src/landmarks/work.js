// What a builder gets to work with and hands back: geometry, solids, labels and a statement of what each thing rests on.

import { cylinder, prism, ramp } from '../shared/colliders.js';
import { MeshBuilder } from '../shared/mesh_builder.js';
import { NOTICES } from './notices.js';

/**
 * @typedef {'osm' | 'overture' | 'official' | 'published' | 'derived' | 'modelled'} Source
 * @typedef {{part: string, src: Source, note?: string}} Basis what a part of the model rests on
 */

/** Ground height under a frame. */
export const groundOf = (work, frame) => work.ground(frame.x, frame.z);

export class Work {
  /**
   * @param {any} landmark entry of landmarks.json
   * @param {{lod: 0 | 1 | 2, terrain?: {heightAt(x: number, z: number): number | null}, landmarks?: any[], faces?: Record<string, any>}} ctx
   *   landmarks: all entries of landmarks.json, so that a model can fit its neighbours. Without them it uses published sizes.
   *   faces: painted lettering by name (src/signage/town_atlas.js). Without it name boards stay blank.
   */
  constructor(landmark, ctx) {
    this.landmark = landmark;
    this.lod = ctx.lod;
    this.terrain = ctx.terrain;
    this.neighbours = ctx.landmarks ?? [];
    this.faces = ctx.faces ?? {};
    /** With the stone of the surface pilot, see pillar.js. */
    this.pilot = Boolean(ctx.pilot);
    this.mb = new MeshBuilder();
    this.colliders = [];
    /** Repeated things drawn from a named prototype: {proto, x, y, z, yaw, scale}. */
    this.instances = [];
    this.labels = [];
    /** @type {Basis[]} */
    this.basis = [];
  }

  /** Mapped landmark by id, or null. */
  find(id) {
    return id === this.landmark.id ? this.landmark : (this.neighbours.find((l) => l.id === id) ?? null);
  }

  ground(x, z) {
    return this.terrain?.heightAt(x, z) ?? 0;
  }

  /** Solid with a flat top; ring in world coordinates, or in those of the frame when one is given. */
  solid(what, ring, y0, y1, frame = null) {
    this.colliders.push(prism(frame ? frame.ring(ring) : ring, y0, y1, `landmark:${this.landmark.id}:${what}`));
  }

  /** Solid whose top rises from the height yA at the local point a to yB at the local point b. */
  slope(what, ring, y0, a, yA, b, yB, frame) {
    this.colliders.push(ramp(frame.ring(ring), y0, frame.out(a), yA, frame.out(b), yB, `landmark:${this.landmark.id}:${what}`));
  }

  post(what, x, z, r, y0, y1) {
    this.colliders.push(cylinder(x, z, r, y0, y1, `landmark:${this.landmark.id}:${what}`));
  }

  label(text, x, y, z, kind, more = {}) {
    this.labels.push({ text, x, y, z, kind, ...more });
  }

  /** Label with the full text of a notice; yaw is the direction the board faces. */
  notice(key, x, y, z, yaw) {
    const { en, or, orStatus, source } = NOTICES[key];
    this.label({ en: en.join('\n'), or: or.join('\n') }, x, y, z, 'notice', { yaw, notice: key, orStatus, source: source?.url ?? null, src: 'modelled' });
  }

  rests(part, src, note) {
    this.basis.push(note ? { part, src, note } : { part, src });
  }

  built() {
    return { parts: this.mb.build(), colliders: this.colliders, instances: this.instances, labels: this.labels, basis: this.basis };
  }
}
