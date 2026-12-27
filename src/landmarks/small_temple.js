// Temples of the list that OSM knows by name: a generic Kalinga temple on the outline given for them. Without an outline
// nothing is built, because a tower at a guessed place would be an invention.

import { withWinding } from '../shared/polygon.js';
import { longFrame } from './blocks.js';
import { axisTowards, Frame, isRing, rect } from './geom.js';
import { kalingaTemple } from './kalinga.js';

/** What sources say about each: buildings from the sanctum to the front and the side they face. */
const KNOWN = Object.freeze({
  'narasimha-temple': Object.freeze({ faces: [-1, 0], src: 'modelled', height: 12 }),
  'tota-gopinath': Object.freeze({ faces: [1, 0], src: 'modelled', height: 11 }),
});

export function buildSmallTemple(work) {
  const { landmark, lod, mb } = work;
  const { faces, height } = KNOWN[landmark.id] ?? { faces: [1, 0], height: 11 };
  const y = work.ground(landmark.x, landmark.z);
  if (landmark.name) work.label(landmark.name, landmark.x, y + (isRing(landmark.rings?.[0]) ? height : 4), landmark.z, 'landmark', { src: landmark.src });
  if (!isRing(landmark.rings?.[0])) return void work.rests('temple', landmark.src, 'known as a point only: the label is shown, nothing is built');

  const ring = withWinding(landmark.rings[0]);
  const { frame, halfLong, halfShort } = longFrame(ring);
  // The row of buildings runs along the longer side, towards the side the temple faces.
  const [fx, fz] = axisTowards([[0, 0], [frame.c, -frame.s], [frame.c + frame.s * 0.01, -frame.s + frame.c * 0.01]], faces);
  const alongX = Math.abs(fx * frame.c - fz * frame.s) > 0.7;
  const [length, width] = alongX ? [2 * halfLong, 2 * halfShort] : [2 * halfShort, 2 * halfLong];
  const front = new Frame(frame.x, frame.z, fx, fz);
  const tower = Math.min(width, length * 0.42);
  const hall = Math.min(width, length * 0.36);
  const row = [
    { form: 'rekha', across: tower * 0.94, along: tower * 0.94, height },
    { form: 'pidha', across: hall * 0.94, along: hall * 0.94, height: height * 0.62, stacks: [4, 3] },
    { form: 'flat', across: hall * 0.8, along: Math.max(2.4, length - tower - hall) * 0.94, height: Math.min(4.2, height * 0.38) },
  ];
  const blocks = [];
  mb.within(front.matrix(y), () => blocks.push(...kalingaTemple(mb, { row, lod, plain: lod === 2 })));
  for (const b of blocks) work.solid('temple', rect(b.halfX, b.halfZ, b.x, b.z), y, y + b.height * (b.form === 'flat' ? 1 : 0.5), front);
  work.rests('temple, outline', landmark.src);
  work.rests('temple, form and height', 'modelled', 'generic Kalinga temple, not a likeness');
}
