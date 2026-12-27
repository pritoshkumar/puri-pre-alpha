// Every sentence the player reads during the walk. Reasons and kinds come from the simulation as short codes; a code without
// a sentence is shown as it is, so that nothing is swallowed.

/** What the use key does. {label} is the vehicle. */
export const ACTIONS = Object.freeze({
  board: 'Get into the {label}',
  mount: 'Get on the {label}',
  stop: 'Ask the driver to stop',
  alight: 'Get out',
  dismount: 'Park and get off',
});

export const REASONS = Object.freeze({
  'too-far': 'Step closer to its left side',
  'way-blocked': 'Something is in between: walk round to its left side',
  height: 'It stands higher or lower than you: walk to where the ground is level with it',
  'not-for-hire': 'It takes nobody now: look for a rickshaw that waits by the road with its driver',
  'vehicle-moving': 'Wait until it stands still',
  'mode-unavailable': 'Not part of this model',
  'walk-only-zone': 'No vehicles inside the temple walls: go out through a gate first',
  'restriction-data-missing': 'Vehicles are switched off: the data on closed streets is missing',
  'no-destination': 'Choose a destination on the map first',
  'plan-first': 'The driver is thinking about the way',
  'not-on-a-usable-street': 'It cannot set off from here',
  'no-legal-stop': 'There is no place on the way where it may stop',
  'no-legal-stop-near-destination': 'No vehicle may go near that place',
  'blocked-by-restricted-zone': 'The way is closed to vehicles',
  'path-touches-restricted-zone': 'The way is closed to vehicles',
  'start-in-restricted-zone': 'No vehicles here',
  'vehicle-refused': 'The driver cannot go on',
  'vehicle-approaching': 'Wait: a vehicle is coming',
  'open-traffic': 'Not here, in the middle of the road',
  'no-room': 'There is no room',
  'next-stop': 'No room to get out here. Going on to the next stop',
  stopping: 'The driver is looking for a place to stop',
  water: 'Not beside the water',
  rail: 'Not on the railway',
  'restricted-zone': 'Vehicles may not be left here',
  surface: 'Vehicles may not be left on this ground',
  'in-the-carriageway': 'Move to the edge of the road first',
  junction: 'Too close to a junction',
  'blocks-the-way': 'It would block the way',
  uneven: 'The ground is uneven here',
  'ground-not-loaded': 'The street ahead is still being built',
  'vehicle-lost': 'The vehicle is gone',
  'vehicle-moved': 'The vehicle has moved',
  // Of a place to stand: a saved one, or one looked for after "I am stuck".
  'no-free-place': 'There is no street near enough. Take "Back to the start on Grand Road"',
  'tile-not-loaded': 'The streets around are still being built. Try again in a moment',
  'outside-terrain': 'The place lies outside the modelled part of Puri',
  'bad-state': 'The numbers of the place make no sense',
  blocked: 'Something stands there',
  enclosed: 'There is no way out of that place',
});

/** Notices that are worth a message, by kind; {…} are fields of the notice. Others are for testers only. */
export const NOTICES = Object.freeze({
  boarding: 'Getting in',
  departed: 'Under way: {length} m',
  arrived: 'You have arrived',
  'stopped-short': 'The driver stops here',
  'boarding-aborted': 'It drove off',
  'ride-delayed': 'Held up in traffic',
  'ride-refused': 'The driver cannot go on',
  'vehicle-lost': 'The vehicle is gone',
  stranded: 'Looking for a free place to stand',
  'no-safe-exit': '{reason}',
  'cannot-park': '{reason}',
  'keep-left': 'Traffic keeps left',
  'against-one-way': 'One-way street: you are going the wrong way',
  kerb: 'A kerb is in the way',
  contact: 'Something is in the way',
  'ground-not-loaded': 'The street ahead is still being built',
});

/** Why a two-wheeler cannot go on, when it is not one of the reasons above. */
export const BOUNDARY = Object.freeze({
  'not-a-roadway': 'The road ends here',
  steps: 'Steps ahead',
  'no-vehicles': 'No vehicles in this lane',
  'no-cycles': 'No cycling in this lane',
  'cycle-access-unknown': 'It is not known whether cycling is allowed here',
  'too-narrow': 'The lane is too narrow',
  'one-way': 'One-way street',
  tunnel: 'No way through the tunnel',
  motorway: 'Not allowed on this road',
});

/** What stopped the walker, by the tag or its first part. Walls and houses need no words. */
export const OBSTACLES = Object.freeze({
  missing: 'The street ahead is still being built',
  lost: 'The street ahead could not be built. Another try follows shortly; please take another way for now',
  limit: 'The modelled part of Puri ends here',
  'limit:ramp': 'The flyover is not part of this model',
  'limit:vehicles': 'No vehicles beyond this point. On foot there is a way past',
});

/** @param {string} tag of a collider @param {boolean} lost the missing ground will not come soon */
export const obstacleText = (tag, lost) => {
  const kind = tag.split(':')[0];
  return kind === 'missing' && lost ? OBSTACLES.lost : (OBSTACLES[tag] ?? OBSTACLES[kind]);
};

export const reasonText = (code) => REASONS[code] ?? code ?? '';

const fill = (text, values) => text.replace(/\{(\w+)\}/g, (_, name) => {
  const v = values[name];
  return name === 'reason' ? reasonText(v) : typeof v === 'number' ? String(Math.round(v)) : (v ?? '');
});

/** @returns {string | null} null when the player need not hear of it */
export function noticeText(notice) {
  if (notice.kind === 'boundary') return notice.text ?? BOUNDARY[notice.reason] ?? reasonText(notice.reason);
  const text = NOTICES[notice.kind];
  return text ? fill(text, notice) : null;
}

/** "Auto-rickshaw" within a sentence. */
const within = (label) => label.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase());

/** Some reasons can be said better when it is known what was wanted and how things stand. */
function offerNote({ action, reason, metres, moving }, to) {
  if (reason === null) return action !== 'board' ? '' : to ? `To: ${to}, or as near as it may go` : 'The map opens first: choose where to go';
  if (reason === 'too-far' && metres !== undefined) return `${REASONS['too-far']}, about ${Math.max(1, Math.round(metres))} m from here`;
  if (reason === 'not-for-hire' && moving) return 'It is under way and takes nobody: look for one that waits by the road';
  if (reason === 'vehicle-moving' && action === 'dismount') return 'Brake until it stands: S or ↓';
  return reasonText(reason);
}

/**
 * @param {import('../sim/simulation.js').Offer} offer @param {string | null} [to] name of the destination, null: none chosen.
 *   Leave it out where nobody asks for it
 * @returns {{key: boolean, text: string, note: string}}
 */
export function offerText(offer, to) {
  const { action, label, ok, reason } = offer;
  return { key: ok, text: fill(ACTIONS[action], { label: within(label) }), note: ok && to === undefined ? '' : offerNote({ ...offer, reason: ok ? null : reason }, to) };
}

const SIDES = ['ahead', 'ahead to the right', 'to the right', 'behind you to the right', 'behind you', 'behind you to the left', 'to the left', 'ahead to the left'];
/** Where something lies for somebody who looks along a view yaw. @param {number} dx metres to the east @param {number} dz to the south */
export const sideOf = (yaw, dx, dz) => SIDES[((Math.round(((Math.atan2(dx, -dz) + yaw) * 4) / Math.PI) % 8) + 8) % 8];

const ONE_OF = Object.freeze({ board: 'waits', mount: 'to borrow' });
/** The nearest vehicles that can be walked up to. @param {ReturnType<import('../sim/simulation.js').Simulation['rides']>} rides @returns {string} */
export function ridesText(rides, { x, z, yaw }) {
  const kinds = new Set();
  const nearest = rides.filter((r) => !kinds.has(r.action) && kinds.add(r.action)); // one to sit in and one to ride, if there are both
  return nearest.map((r) => `${r.label} ${ONE_OF[r.action]} ${distanceText(Math.max(5, r.metres))} ${sideOf(yaw, r.x - x, r.z - z)}`).join(' · ');
}

/** What the keys do just now, for the list one can call up during the walk. By state of the simulation. */
const ALWAYS = Object.freeze([['M', 'full city map and directions'], ['N', 'small map on or off'], ['H', 'put this list away'], ['Esc', 'menu and settings']]);
const LOOK = ['Mouse or ← →', 'look around; no mouse is needed'];
export const CONTROLS = Object.freeze({
  foot: [['W A S D or arrows', 'walk, turn with ← →'], ['Shift', 'run'], LOOK, ['E or Enter', 'get into or on the vehicle beside you: stand at its left side'], ...ALWAYS],
  riding: [['E or Enter', 'ask the driver to stop'], LOOK, ...ALWAYS],
  seated: [['E or Enter', 'get out'], LOOK, ...ALWAYS],
  driving: [['W or ↑', 'ride'], ['S or ↓', 'brake'], ['A D or ← →', 'steer'], ['E or Enter', 'park and get off, once it stands'], ...ALWAYS],
});
/** Getting on and off takes a moment in which only looking is possible. */
const MOVING = [LOOK, ...ALWAYS];
export const controlsFor = (state) => CONTROLS[state] ?? MOVING;

/** Where one is, when the street has no name: what has one, and how far it is. @param {import('../sim/street_label.js').PlaceLabel['near']} near */
export function nearText(near) {
  if (!near) return 'no named street or landmark within 250 m';
  const name = near.kind === 'station' ? `${near.en} (railway station)` : near.en;
  return near.metres < 1 ? `at ${name}` : `near ${name}, ${distanceText(Math.max(5, near.metres))}`;
}

/** 40 m, 850 m, 1.2 km */
export function distanceText(metres) {
  if (metres < 1000) return `${metres < 100 ? Math.max(0, Math.round(metres / 5) * 5) : Math.round(metres / 10) * 10} m`;
  return `${(metres / 1000).toFixed(1)} km`;
}

/** Walking time at the normal pace. */
export function walkingTime(metres, speed) {
  const minutes = Math.max(1, Math.round(metres / speed / 60));
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

/** Metres from which on the end of the way and a spot without a name are told apart. As near as src/sim/guide.js calls arrived. */
const APART = 6;

/** Whether the way leads to a mere spot on the map: no name, and not a gate at which the guide ends on purpose. */
const toBareSpot = ({ target, route, note, problem }) => Boolean(route && target && target.name === null && note == null && !problem);

/** What the guide says at the end of the way. @param {any} guide @param {string} state of the simulation @param {{x: number, z: number} | null} at the player */
export function arrivedText(guide, state, at) {
  const away = state === 'foot' && at && guide.arrived && toBareSpot(guide) ? Math.hypot(at.x - guide.target.x, at.z - guide.target.z) : 0;
  return away > APART ? `Mapped route ended here. Chosen point is about ${distanceText(away)} away.` : 'You are there';
}

/** What the map says after the length of the way. @param {any} guide @param {string} state of the simulation */
export function wayNote(guide, state) {
  const away = state === 'foot' && toBareSpot(guide) ? guide.route.to?.dist : 0;
  return away > APART ? `The mapped route ends about ${distanceText(away)} from your chosen point.` : (guide.note ?? 'A rickshaw takes you there as well.');
}

const POINTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
/** Compass point of a view yaw. */
export const compassPoint = (yaw) => POINTS[((Math.round((-yaw * 4) / Math.PI) % 8) + 8) % 8];
