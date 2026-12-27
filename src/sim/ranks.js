// Where rickshaws wait for passengers: at the places most people come from or go to. All of it is MODELLED: that there are
// such places by the temple, along the beach road and at the sights is assumed, like their exact spots and the number of vehicles. The
// traffic module puts each of them at the nearest kerb where vehicles may stand. At the railway station they wait in the bays of the
// forecourt instead: STAND in src/street/station_plan.js.

const ALL = ['battery_rickshaw', 'auto_rickshaw', 'cycle_rickshaw'];

/** @type {ReadonlyArray<{name: string, x: number, z: number, types: string[]}>} */
export const RANKS = Object.freeze([
  { name: 'Market Square, by the closed end of Grand Road', x: 440, z: -292, types: [...ALL, 'battery_rickshaw', 'cycle_rickshaw'] },
  { name: 'Gundicha Temple', x: 2202, z: -1310, types: ALL },
  { name: 'Swargadwar', x: -70, z: 1325, types: [...ALL, 'cycle_rickshaw'] },
  { name: 'Puri Lighthouse', x: -1220, z: 1685, types: ALL },
  { name: 'Narendra tank', x: 791, z: -798, types: ALL },
  { name: 'Beach in the east (Niladri Beach)', x: 1837, z: 777, types: ALL },
  { name: 'West side of the temple', x: -190, z: 25, types: ALL },
]);
