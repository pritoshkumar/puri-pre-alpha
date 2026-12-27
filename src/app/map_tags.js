// What a map's own tags say of a house's height, floors and colours, in words for the two places that show them. A tag is
// what somebody entered on the map: nobody here has checked it. The page does not hold the dimensions of the drawn houses,
// so none are stated; the one exception is the house whose parapet is set to its tag.

import { fittedHeightTag } from '../arch/mapped_height.js';

/** Storeys are never drawn lower than this (MIN_STOREY in src/arch/profile.js), metres. */
export const LEAST_FLOOR = 2.4;

/**
 * @param {any} b record of a house
 * @returns {null | {values: string[], conflict: string | null, drawn: string | null, colours: boolean, roofColour: boolean}} null: no such tag
 */
export function mapTags(b) {
  if (b?.src !== 'osm') return null;
  const wall = b.tags?.['building:colour'];
  const roof = b.tags?.['roof:colour'];
  const values = [b.levels && `${b.levels} floors`, b.height && `height ${b.height} m`, wall && `wall colour ${wall}`, roof && `roof colour ${roof}`].filter(Boolean);
  if (!values.length) return null;
  const conflict = b.height && b.levels && b.height / b.levels < LEAST_FLOOR
    ? `height and floor tags conflict: under ${LEAST_FLOOR} m a floor, the least drawn here; which is right is not known` : null;
  // A landmark is built by its own module and says for itself what it rests on.
  const drawn = b.landmark ? null
    : fittedHeightTag(b) ? 'drawn parapet top set to the height tag, modelled; things on the roof stand higher'
      : b.height ? 'drawn height is modelled and may differ from the tag; its size is not stated here'
        : b.levels ? 'drawn height is modelled from the floor count; its size is not stated here' : null;
  return { values, conflict, drawn, colours: Boolean(wall || roof), roofColour: Boolean(roof) };
}
