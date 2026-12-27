// Destinations offered on the map: landmarks of the world data, under the name they have on the map unless a common English
// one is given here. `at` names the landmark one walks to; for a gate of the temple that is the place in front of it, never
// the gateway itself. Two places have no landmark of their own: their points were worked out from the map, on the street or
// walking line that is named beside them.

/** Common names. Where nothing is listed, the mapped name is shown as it is. */
const PLACES = [
  { at: 'lion-gate', name: 'Shree Jagannath Temple, Lion Gate', major: true },
  { at: 'gundicha-gate', name: 'Gundicha Temple', major: true },
  { at: 'puri-station', name: 'Puri railway station', major: true },
  { id: 'swargadwar-front', name: 'Swargadwar', x: -58.2, z: 1363.8, major: true }, // Marine Drive beside the site, way/746288616
  { id: 'town-beach', name: 'Town beach', x: 117, z: 1319, major: true }, // the walking line on the sand
  { at: 'golden-beach', name: 'Beach in the east (Niladri Beach)', major: true },
  { at: 'puri-lighthouse', name: 'Puri Lighthouse', major: true },
  { at: 'narendra-tank', name: 'Narendra Tank', major: true },
  { at: 'atharanala-bridge', name: 'Atharanala Bridge', major: true },
  { at: 'south-gate', name: 'South gate of the temple' },
  { at: 'west-gate', name: 'West gate of the temple' },
  { at: 'north-gate', name: 'North gate of the temple' },
  { at: 'shveta-ganga', name: 'Shveta Ganga' },
  { at: 'markandeya-tank', name: 'Markandeya Tank' },
  { at: 'indradyumna-tank', name: 'Indradyumna Tank' },
  { at: 'tota-gopinath', name: 'Tota Gopinath Temple' },
  { at: 'jagannath-ballav' },
  { at: 'sri-nahar' },
];

/** Market Square: the junction where Grand Road opens towards the temple. It is not on the map: its place was
 * inferred from the address of one mapped shop, node/13564470807, about 75 m away. The barricades that end the traffic
 * are behind one; down the road the tower of the temple stands free of all houses. */
export const START = Object.freeze({ x: 401, z: -252, yaw: Math.atan2(401 - 209, -252 + 91), name: 'Grand Road, Market Square' });

/** @param {Array<{id: string, x: number, z: number, name: any, inside?: boolean}>} landmarks */
export function placesOf(landmarks) {
  const known = new Map(landmarks.map((l) => [l.id, l]));
  const list = PLACES.flatMap(({ at, id = at, name, x, z, major = false }) => {
    if (!at) return [{ id, name, x, z, major }];
    const l = known.get(at);
    if (!l || l.inside === false) return [];
    const [px, pz] = l.passage?.line[0] ?? [l.x, l.z];
    return [{ id, name: name ?? l.name?.en ?? at, x: px, z: pz, major }];
  });
  return [...list, { id: 'start', name: START.name, x: START.x, z: START.z, major: true }];
}
