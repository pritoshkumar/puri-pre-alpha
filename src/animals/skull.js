// Places on a head, whichever way it points.

/** The frame of the head: s metres from the poll towards the muzzle, x to the left, d outwards from the line of the forehead. */
export class Skull {
  /**
   * @param {number[]} poll @param {number} pitch radians by which the muzzle is lower than the poll
   * @param {number[]} size of this head relative to the one described: width, length, depth
   */
  constructor(poll, pitch, size = [1, 1, 1]) {
    const [c, s] = [Math.cos(pitch), Math.sin(pitch)];
    this.poll = poll;
    this.along = [0, -s, c];
    this.up = [0, c, s];
    this.size = size;
  }

  at(s, x, d) {
    const [kx, ks, kd] = this.size;
    return [x * kx, this.poll[1] + s * ks * this.along[1] + d * kd * this.up[1], this.poll[2] + s * ks * this.along[2] + d * kd * this.up[2]];
  }

  /** Coordinates of a point of the bind pose in this frame, in the measure of the head described. */
  of([x, y, z]) {
    const [dy, dz] = [y - this.poll[1], z - this.poll[2]];
    return [(dy * this.along[1] + dz * this.along[2]) / this.size[1], x / this.size[0], (dy * this.up[1] + dz * this.up[2]) / this.size[2]];
  }
}
