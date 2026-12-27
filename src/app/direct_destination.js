// Direct arrivals are limited to named OSM landmarks already present in this frozen world.
// The destination is a point on the existing open walking network near the landmark, never its interior.
import { GroundProbe } from '../core/collision_world.js';
import { Scout } from '../core/scout.js';
import { Walker, yawTowards } from '../core/walker.js';
import { WalkerPort } from '../mobility/walker_port.js';

export const DIRECT_IDS = Object.freeze([
  'lion-gate', 'gundicha-gate',
  'puri-lighthouse', 'golden-beach',
]);

// Existing modeled forecourt walking edge, clear of the gatehouse and Aruna pillar.
// One third along it frames the Lion Gate exterior clear of the pillar. If this exact source edge changes,
// refuse the direct offer instead of falling back into the covered passage.
const LION_EXTERIOR_EDGE = 'area/lion-gate-forecourt#57';

function lionExterior(nav) {
  const edge = nav.edges.find((entry) => entry.id === LION_EXTERIOR_EDGE);
  if (!edge || edge.kind !== 'area' || edge.component !== 0 || edge.line.length !== 2 ||
      Math.hypot(edge.line[0][0] - 150.5, edge.line[0][1] - 68.5) > 0.01 ||
      Math.hypot(edge.line[1][0] - 161.5, edge.line[1][1] - 41.5) > 0.01) return null;
  return { x: edge.line[0][0] + (edge.line[1][0] - edge.line[0][0]) / 3,
    z: edge.line[0][1] + (edge.line[1][1] - edge.line[0][1]) / 3 };
}

/** Derive an arrival solely from the mapped source and its open walking line. */
export function directDestination(id, landmarks, places, sim) {
  if (!DIRECT_IDS.includes(id)) return null;
  const landmark = landmarks.find((entry) => entry.id === id);
  const place = places.find((entry) => entry.id === id);
  if (!landmark || landmark.src !== 'osm' || landmark.inside !== true || !place ||
      !Number.isFinite(landmark.x) || !Number.isFinite(landmark.z) ||
      !Number.isFinite(place.x) || !Number.isFinite(place.z)) return null;
  const arrival = id === 'lion-gate' ? lionExterior(sim.nav) : place;
  if (!arrival) return null;
  const snap = sim.nav.nearest(arrival.x, arrival.z, { maxDist: id === 'lion-gate' ? 0.01 : 45,
    component: 0, closed: sim.guide.closed,
    accept: (edge) => (id !== 'lion-gate' || edge.id === LION_EXTERIOR_EDGE) &&
      (edge.kind !== 'street' ||
      (edge.seg?.cls !== 'service' && edge.seg?.foot === true && edge.seg?.access !== 'private')) });
  if (!snap || sim.guide.isInside(snap)) return null;
  const yaw = yawTowards(landmark.x - snap.x, landmark.z - snap.z);
  return { id, name: place.name, x: snap.x, z: snap.z, yaw, source: landmark.id, offset: snap.dist };
}

/** Check the loaded native pedestrian world before any simulation state is changed. */
export function safeArrival(target, sim) {
  if (!target || !DIRECT_IDS.includes(target.id) ||
      ![target.x, target.z, target.yaw].every(Number.isFinite) ||
      sim.guide.isInside(target) || sim.collision.missingAt(target.x, target.z)) return false;
  const base = sim.collision.baseAt(target.x, target.z, new GroundProbe());
  if (base.missing || base.surface?.kind === 'water' || base.surface?.kind === 'sea' ||
      sim.collision.standAt(target.x, target.z, base.y) === null) return false;
  const scout = new Scout(sim.collision, sim.walker.body, undefined, sim.walker.climber.tags);
  const spot = scout.nearestPlace(target.x, null, target.z,
    { zones: sim.zones, nav: sim.nav, maxDist: 0, stay: true, climb: false });
  return !!spot && spot.reason === null && spot.dist === 0 &&
    !sim.guide.isInside(spot) && Number.isFinite(spot.y);
}

/** Run the native restore on a separate walker. Nothing in the live player changes on refusal or throw. */
export function prepareDirectArrival(target, sim) {
  if (sim.state !== 'foot') return { ok: false, reason: 'not-on-foot' };
  try {
    if (!safeArrival(target, sim)) return { ok: false, reason: 'unsafe-arrival' };
    const walker = new Walker(sim.collision, {
      zones: sim.zones, body: sim.walker.body, bob: sim.walker.bob,
      stepSmoothing: sim.walker.stepSmoothing, climbable: sim.walker.climber.tags,
    });
    const placed = walker.restore({ x: target.x, z: target.z, yaw: target.yaw, pitch: 0, pace: 'walk' }, { nav: sim.nav });
    if (!placed?.ok || placed.moved || placed.reason !== null ||
        ![walker.position.x, walker.position.y, walker.position.z, walker.yaw].every(Number.isFinite) ||
        Math.hypot(walker.position.x - target.x, walker.position.z - target.z) > 0.01 ||
        Math.abs(walker.yaw - target.yaw) > 1e-6) return { ok: false, reason: 'native-refusal' };
    const port = new WalkerPort(walker);
    const guide = Object.assign(Object.create(Object.getPrototypeOf(sim.guide)), sim.guide);
    guide.clear(); // A successful direct landing ends the previous directions choice.
    const view = { ...sim.view, eye: [walker.eye.x, walker.eye.y, walker.eye.z],
      yaw: walker.yaw, pitch: walker.pitch, roll: 0 };
    return { ok: true, walker, port, pose: port.pose(), view, guide };
  } catch {
    return { ok: false, reason: 'native-error' };
  }
}

/** Commit only a fully prepared on-foot arrival. The source objects stay intact until this point. */
export function commitDirectArrival(sim, ready) {
  if (!ready?.ok || sim.state !== 'foot') return false;
  sim.walker = ready.walker;
  sim.mobility.walker = ready.port;
  sim.mobility.pose = ready.pose;
  sim.view = ready.view;
  sim.head = 0;
  sim.guide = ready.guide;
  return true;
}
