// The pedestrians of a simulation: src/people/crowd.js connected to the ground, the streets, the vehicles and the animals of this
// town.

import { Crowd } from '../people/crowd.js';

/** @param {{seed?: string | number, density?: number}} [o] density: 1 = ordinary day @returns for the option `crowd` of Simulation */
export const crowdWith = ({ seed = 1, density = 1 } = {}) => (sim) => new Crowd({
  nav: sim.nav, world: sim.collision, zones: sim.zones, landmarks: sim.landmarks, vehicles: (put) => sim.eachObstacle(put), seed, density,
});
