// What is modelled in a hand or on the palms, put down: matrices that take it from the bind pose of its skeleton into an upright
// frame of its own. They are rows of the clip table (ClipLibrary.things.down), so a bag on the ground is drawn like one in a hand.

import { matInvertRigid, matMul } from './mathx.js';
import { bowlAt, idle } from './poses.js';
import { gripPoint } from './props.js';
import { JOINT, Pose, RIGS } from './skeleton.js';

const HAND = JOINT.hand_r * 12;

const shifted = (m, [x, y, z]) => {
  m[3] -= x;
  m[7] -= y;
  m[11] -= z;
  return m;
};

/** What hangs from the right fist: the middle of the fist becomes the origin, y is up. */
export function fromFist(rig) {
  const m = new Float64Array(12);
  matInvertRigid(RIGS[rig].bindWorld, HAND, m, 0);
  return shifted(m, gripPoint(RIGS[rig].body, 'r'));
}

/** What stands on both palms, as the clips hold it: its base becomes the origin. */
export function fromPalms(rig, bearing) {
  const pose = new Pose(RIGS[rig]);
  idle(pose, 0, bearing);
  const inverse = new Float64Array(12);
  const m = new Float64Array(12);
  matInvertRigid(RIGS[rig].bindWorld, HAND, inverse, 0);
  matMul(pose.world, HAND, inverse, 0, m, 0);
  return shifted(m, bowlAt(pose));
}

/** Manners of holding something that can be put down, and the skeletons that have them. */
export const PUT_DOWN = Object.freeze({ bag: ['man', 'woman', 'elder_man'], offering: ['man', 'woman', 'elder_woman'] });
