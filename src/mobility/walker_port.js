// The native Walker (src/core/walker.js) as mobility sees it.
//
// Two yaw conventions meet here. The Walker follows the camera: yaw 0 looks NORTH (-z). Vehicles follow boxRing and
// rotationY: yaw 0 faces SOUTH (+z). Both grow to the left, so they differ by half a turn. Everything inside this module,
// including view().pose.yaw, uses the vehicle convention; cameraYaw() converts for the camera.

import { wrap } from './frame.js';

export const cameraYaw = (vehicleYaw) => wrap(vehicleYaw + Math.PI);
export const vehicleYaw = (yaw) => wrap(yaw + Math.PI);

export class WalkerPort {
  /** @param {import('../core/walker.js').Walker} walker the caller keeps turning walker.yaw and pitch itself */
  constructor(walker) {
    this.walker = walker;
  }

  pose() {
    const { position, yaw } = this.walker;
    return { x: position.x, y: position.y, z: position.z, yaw: vehicleYaw(yaw) };
  }

  /** @returns {object[]} native contacts */
  step(dt, input) {
    return this.walker.step(dt, input);
  }

  /** Put the walker down where getting off ended. Free ground was checked before; the Walker checks again. */
  place({ x, y, z, yaw }) {
    this.walker.spawn(x, z, { y, yaw: cameraYaw(yaw) });
  }
}
