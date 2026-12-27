// The animals of a simulation: src/animals/herd.js connected to the ground, the streets, the vehicles and the people of this town.

import { Herd } from '../animals/index.js';

/** @param {{seed?: string | number, density?: number}} [o] density: 1 = ordinary day @returns for Simulation.admit() */
export const herdWith = ({ seed = 1, density = 1 } = {}) => (sim) => new Herd({
  nav: sim.nav, world: sim.collision, zones: sim.zones, landmarks: sim.landmarks, vehicles: (put) => sim.eachVehicle(put), people: () => sim.crowd, seed, density,
});
