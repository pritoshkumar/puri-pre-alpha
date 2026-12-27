// Landmarks of Puri as exterior models. Entry point of src/landmarks (docs/ARCHITECTURE.md section 6).
//
// Sources, dimensions, disagreements and assumptions: docs/references/landmarks.md.

import { buildBathingPlatform, buildBazaar } from './court_buildings.js';
import { buildCorridor } from './corridor.js';
import { corridorObstacles } from './corridor_plan.js';
import { courtObstacles as onTheCourt } from './court_plan.js';
import { buildGate } from './gates.js';
import { buildGundicha, buildGundichaGate } from './gundicha.js';
import { buildInnerWall } from './inner_wall.js';
import { buildLighthouse } from './lighthouse.js';
import { buildNarendra } from './narendra.js';
import { buildPillar } from './pillar.js';
import { buildPlatforms } from './platforms.js';
import { buildKitchen, buildPrecinct } from './precinct.js';
import { buildSmallTemple } from './small_temple.js';
import { buildStation } from './station.js';
import { buildSwargadwar } from './swargadwar.js';
import { buildTempleGroup } from './temple_group.js';
import { Work } from './work.js';

export { gatePassage } from './court_plan.js';
export { GATE_NAMES, NOTICES } from './notices.js';
export { platformWays } from './platforms.js';

const BUILDERS = Object.freeze({
  'jagannath-precinct': buildPrecinct,
  'jagannath-inner-wall': buildInnerWall,
  'jagannath-temple': buildTempleGroup,
  'temple-kitchen': buildKitchen,
  'lion-gate': buildGate,
  'north-gate': buildGate,
  'south-gate': buildGate,
  'west-gate': buildGate,
  'aruna-pillar': buildPillar,
  'snan-bedi': buildBathingPlatform,
  'ananda-bazar': buildBazaar,
  'parikrama-corridor': buildCorridor,
  'gundicha-temple': buildGundicha,
  'gundicha-gate': buildGundichaGate,
  swargadwar: buildSwargadwar,
  'puri-station': buildStation,
  'puri-platforms': buildPlatforms,
  'puri-lighthouse': buildLighthouse,
  'narendra-tank': buildNarendra,
  'narasimha-temple': buildSmallTemple,
  'tota-gopinath': buildSmallTemple,
});

/**
 * Outlines of what these models put on ground that is open on the map: parapets, small buildings, sheds and closed gates on the
 * temple court, and everything with a footprint in the Parikrama corridor. For the walk graph.
 * @param {any[]} landmarks all entries of landmarks.json
 * @returns {Array<{id: string, ring: Array<[number, number]>}>}
 */
export const courtObstacles = (landmarks) => [...onTheCourt(landmarks), ...corridorObstacles(landmarks)];

export const LANDMARK_IDS = Object.freeze(Object.keys(BUILDERS));

/**
 * @param {any} landmark entry of data/world/landmarks.json
 * @param {{lod: 0 | 1 | 2, terrain?: {heightAt(x: number, z: number): number | null}, landmarks?: any[], faces?: Record<string, any>}} ctx
 *   landmarks: the whole of landmarks.json. The wall leaves its openings where the gatehouses are mapped; without the list it
 *   takes their places from the 1910 plan, which is up to 2 m off. faces: painted lettering from the signage module.
 * @returns {{parts: any[], colliders: any[], instances: any[], labels: any[], basis: Array<{part: string, src: string, note?: string}>}}
 */
export function buildLandmark(landmark, ctx) {
  const work = new Work(landmark, ctx);
  const build = BUILDERS[landmark.id];
  if (build) build(work);
  else if (landmark.name) work.label(landmark.name, landmark.x, work.ground(landmark.x, landmark.z) + 4, landmark.z, 'place', { src: landmark.src });
  return work.built();
}
