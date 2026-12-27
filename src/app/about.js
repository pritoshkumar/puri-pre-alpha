// "About this model": what comes from maps, what was made up, what is missing, and whose data it is.

const MAPPED = [
  'Course, connection, class and name of the streets; coastline, beach, tanks and railway; outlines of the temples, walls and gates that are mapped; some houses.',
  'Outlines of most houses: traced by machines from satellite images. Nobody has compared them with the place.',
];
const DERIVED = [
  'Grand Road is laid out 41 m wide: the High Court of Orissa gives 39 to 43 m in an order of 3 July 2024. The temple corridor follows its published design widths, read only as excerpts. Neither is a survey.',
  'The ways across squares and beach.',
  'Which street you are on: the mapped line nearest to you. Where it has no name on the map, the program says so and names the nearest street or landmark that has one, with the distance as the crow flies.',
  'Where the sun stands: computed for Puri on 24 December 2026, a quarter past nine in the morning.',
  'Market Square, where the walk begins, is not on the map: its place was inferred from one address nearby.',
];
const MODELLED = [
  'Everything that is not on a map: heights, fronts, colours and roofs of the houses, shops and their boards, walls, yards and trees, street surfaces, lamps, wires, stalls, the places of signs, barricades and fences, the stand in front of the station, the surf, vehicles, boats on the beach, people, cattle, street dogs and birds, and how many there are.',
  'Widths of nearly all streets: a usual width for their class, made narrower where the houses leave less room. Only about 2 % of the street length has a width on the map.',
  'Grand Road is closed to vehicles near the temple. That this holds on an ordinary day is assumed.',
  'Clouds, haze and the dirt on the walls. The haze is about as thick as the clearest month measured in Bhubaneswar.',
  'The temples outside, after published measurements and descriptions. The tower and the halls of Shree Jagannath Temple are simplified. Two low buildings beside the Lion Gate are on no map: they were placed from two photographs, their depth, rear and roof are made up. The pillar before the gate stands where photographs show it, not at its point on the map. The lighthouse follows a light list and the map (25 m, black and white); its authority gives 40 m, red and white.',
  'The court inside the outer temple wall. It stands for the real one only roughly. The inner gates are closed: behind them only the outsides of the towers and halls are shown.',
];
const MISSING = [
  'Height of the land: there is no elevation data, so the ground is flat, apart from the beach, whose slope is assumed, and the raised court of the temple. How high it lies above the sea is an assumption.',
  'What has changed since the maps were drawn. Rows of stalls, barriers and building sites change every few months.',
  'A check of the Odia by a fluent reader. The words on public signs are copied from pages of the district administration, those on the boards of shops from newspapers, dictionaries and other pages; the notices of this model are in English only, because nobody has checked their Odia.',
  'The camels that carry visitors along the beach.',
];
const SILENT = 'Sound: there is none.';
/** With the sound comes what it is. */
const HEARD = [
  'Steps, wheels, engines, bells, wind, water, traffic and the music are computed: none of them was recorded, in Puri or elsewhere. What is heard at the sea was made for running water and stands in for the surf.',
  'There are no voices, no chants and no rites, and no guide speaks. Inside the outer temple wall only wind and your own steps are heard.',
];
/** And with the recorded steps and the murmur. */
const RECORDED = [
  'Steps on paved ground, earth and gravel are recordings, and so is the murmur of people; none of them was made in Puri or in Odisha. For running on earth stands a run on rocky ground. The murmur is that of a fair elsewhere, made dull so that no words should be understood; how strong it is goes by how many people are near.',
  'Steps on sand and grass and in water, wheels, engines, bells, wind, water, traffic and the music are computed. What is heard at the sea was made for running water and stands in for the surf.',
  'Nobody speaks to you, there are no chants and no rites, and no guide. Inside the outer temple wall only wind and your own steps are heard.',
];

const node = (doc, tag, text, ...children) => {
  const n = doc.createElement(tag);
  if (text) n.textContent = text;
  n.append(...children);
  return n;
};

/**
 * @param {any} box element to fill
 * @param {{index: any, notes: string[], problems: Iterable<string>, recordings?: Array<{creator: string, license: string, description: string, site?: string}>}} facts
 *   index.json; what the program itself found missing; the recordings among the sounds, if there is any sound
 */
export function fillAbout(box, { index, notes, problems, recordings }) {
  const doc = box.ownerDocument;
  const list = (title, items) => [node(doc, 'h3', title), node(doc, 'ul', '', ...items.map((t) => node(doc, 'li', t)))];
  const { metrics, credits, inputs } = index;
  const osm = inputs?.find((i) => i.dataset === 'OpenStreetMap');
  const numbers = [
    `${Math.round(metrics.streetKm)} km of streets and ${metrics.footprints.toLocaleString('en')} house outlines on ${index.coverage?.areaKm2 ? `${index.coverage.areaKm2.toFixed(1)} km²` : 'the modelled ground'}.`,
    `${(metrics.shareWithLevelsOrHeight * 100).toFixed(1)} % of the houses have a mapped height or number of floors.`,
    ...(osm ? [`State of the map: ${osm.osmBaseTimestamp.slice(0, 10)}.`] : []),
  ];
  const broken = [...problems];
  box.replaceChildren(
    node(doc, 'p', 'A model of central Puri for walking about, made from open map data. It is neither a survey nor a picture of the present state.'),
    ...list('Taken from maps', MAPPED),
    ...list('Worked out from maps and documents', DERIVED),
    ...list('Made up to look plausible', MODELLED),
    ...list('Not there', recordings ? MISSING : [...MISSING, SILENT]),
    ...(recordings ? list('Sound', [...(recordings.some((r) => r.site) ? RECORDED : HEARD), ...recordings.map((r) => `${r.description}: ${r.creator}, ${r.site ?? 'Wikimedia Commons'}, ${r.license}.`)]) : []),
    ...list('In numbers', [...numbers, ...(broken.length ? [`${broken.length} things could not be built in this session, for example: ${broken[0]}`] : [])]),
    ...list('Notes', notes.length ? notes : ['none']),
    node(doc, 'h3', 'Sources'),
    node(doc, 'ul', '', ...credits.map((c) => node(doc, 'li', `${c.text}, ${c.licence}${c.licenceUrl ? ` (${c.licenceUrl})` : ''}: ${c.url}`)), node(doc, 'li', 'Lettering: Noto Sans Oriya, SIL Open Font License 1.1'), node(doc, 'li', 'Setting of the Odia letters: after the method of HarfBuzz, "Old MIT" licence, LICENSES/HarfBuzz-COPYING.txt')),
    node(doc, 'p', `${index.changes ? `${index.changes} ` : ''}The adapted map data in data/world is available under the Open Database License 1.0${index.licenceUrl ? `: ${index.licenceUrl}` : ''}. See LICENSES/LEDGER.md.`),
  );
}

/** One line for the edge of the picture. */
export const creditLine = (credits) => credits.map((c) => c.text).join(' · ');
