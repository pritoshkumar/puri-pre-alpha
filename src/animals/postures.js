// Postures in which an animal rests for a long time. Each is modelled as a body of its own (makeFigure in body.js), so that legs are
// folded and bellies lie flat without anything bent out of shape.

import { Pose } from './rig.js';

/**
 * Cattle at rest: on the breastbone and the right hip, forelegs folded under the chest with the knees in front, the left hind leg beside the
 * belly, the right one under it, head up to chew.
 */
function cattleLying(pose, animal) {
  const k = animal.fit.thick;
  // The belly of the standing cow is 0.503 m above the ground; lying it is pressed in by a tenth of the depth of the trunk.
  pose.root = [0.02 * k, -animal.fit.y(0.503) - 0.052 * animal.fit.trunk[1], 0];
  pose.turn('pelvis', -2, 0, 13).turn('loin', 0, 3, -4).turn('chest', 1, 3, -6).grow('loin', 1.1, 0.98, 1).grow('chest', 1.03, 1, 1).grow('belly', 1.05);
  pose.turn('neck_low', -16, -4, -1).turn('neck', -9, -5, 0).turn('head', 14, -4, 0);
  // Forelegs.
  for (const [n, s] of [['l', 1], ['r', -1]]) {
    pose.lay(`humerus_${n}`, `radius_${n}`, [s * 0.05, -0.165], 0.098 * k, [1, s * 0.15, 0]);
    pose.lay(`radius_${n}`, `cannon_${n}`, [s * 0.05, 0.28], 0.05 * k, [1, s * 0.3, 0]);
    pose.lay(`cannon_${n}`, `foot_${n}`, [-s * 0.05, -0.21], 0.034 * k, [1, s * 0.2, 0]);
    pose.lay(`foot_${n}`, tipOf(animal, `foot_${n}`, 0.09 * k, 0.05 * k), [-s * 0.01, -0.1], 0.034 * k, [1, s * 0.2, 0]);
  }
  // Left hind leg: beside the belly, its outer side up.
  pose.aim('femur_l', 'tibia_l', [0.15, -0.055, 0.265], [0.8, 0.6, -0.2]);
  pose.lay('tibia_l', 'shank_l', [0.045, -0.25], 0.052 * k, [0.75, 0.65, 0]);
  pose.lay('shank_l', 'toe_l', [0.03, 0.3], 0.036 * k, [0.6, 0.8, 0]);
  pose.lay('toe_l', tipOf(animal, 'toe_l', 0.09 * k, 0.05 * k), [-0.02, 0.1], 0.03 * k, [0.6, 0.8, 0]);
  // Right hind leg: under the belly.
  pose.aim('femur_r', 'tibia_r', [-0.09, -0.15, 0.25], [1, 0.3, 0]);
  pose.lay('tibia_r', 'shank_r', [0.1, -0.29], 0.05 * k, [0.9, -0.4, 0]);
  pose.lay('shank_r', 'toe_r', [0.12, 0.27], 0.034 * k, [0.7, -0.7, 0]);
  pose.lay('toe_r', tipOf(animal, 'toe_r', 0.09 * k, 0.05 * k), [0.03, 0.1], 0.034 * k, [0.7, -0.7, 0]);
  // The tail lies round the thigh.
  pose.aim('tail_1', 'tail_2', [0.03, -0.125, -0.03]).aim('tail_2', 'tail_3', [0.07, -0.165, -0.025]).lay('tail_3', 'tail_4', [0.12, 0.04], 0.05 * k).lay('tail_4', 'tail_5', [0.13, 0.11], 0.018 * k);
  pose.lay('tail_5', tipOf(animal, 'tail_5', 0.2 * k, 0), [0.09, 0.17], 0.02 * k);
}

/** The ends of legs and tail are bones without a joint after them: a point of the bind pose to aim at. */
export const tipOf = (animal, name, down, ahead) => { const p = animal.rig.place(name); return [p[0], p[1] - down, p[2] + ahead]; };

/** A dog on its breastbone, forelegs stretched out in front, hind legs folded beside the belly, head up. */
function dogLying(pose, animal) {
  pose.root = [0, -0.345, 0];
  pose.turn('pelvis', -10, 0, 7).turn('loin', 4, 0, -3).turn('chest', 6, 0, -4).grow('loin', 1.04);
  pose.turn('neck_low', 6, 6, 0).turn('neck', 4, 8, 0).turn('head', -4, 6, 0);
  for (const [n, s] of [['l', 1], ['r', -1]]) {
    pose.lay(`humerus_${n}`, `radius_${n}`, [s * 0.02, -0.095], 0.032, [1, s * 0.1, 0]);
    pose.lay(`radius_${n}`, `cannon_${n}`, [n === 'l' ? 0.02 : 0.012, 0.18], 0.018, [1, 0, 0]);
    pose.lay(`cannon_${n}`, `foot_${n}`, [0, 0.07], 0.017, [1, 0, 0]);
    pose.lay(`foot_${n}`, tipOf(animal, `foot_${n}`, 0.03, 0.03), [0, 0.04], 0.01, [1, 0, 0]);
    pose.aim(`femur_${n}`, `tibia_${n}`, [s * 0.075, 0.015, 0.125], [0.75, s * 0.65, -s * 0.2]);
    pose.lay(`tibia_${n}`, `shank_${n}`, [s * 0.012, -0.175], 0.03, [0.85, s * 0.5, 0]);
    pose.lay(`shank_${n}`, `toe_${n}`, [s * 0.02, 0.11], 0.019, [0.9, s * 0.4, 0]);
    pose.lay(`toe_${n}`, tipOf(animal, `toe_${n}`, 0.03, 0.03), [s * 0.004, 0.04], 0.012, [0.95, s * 0.25, 0]);
  }
  pose.aim('tail_1', 'tail_2', [0.01, -0.03, -0.06]).lay('tail_2', 'tail_3', [0.05, -0.04], 0.024).lay('tail_3', 'tail_4', [0.055, 0.005], 0.02).lay('tail_4', 'tail_5', [0.045, 0.03], 0.018);
  pose.lay('tail_5', [0.028, 0.602, -0.168], [0.03, 0.05], 0.012);
}

/** Sitting: haunches on the ground, forelegs upright. */
function dogSitting(pose, animal) {
  pose.root = [0, -0.325, 0.03];
  pose.turn('pelvis', -50, 0, 0).turn('loin', -3).turn('chest', 0);
  pose.turn('neck_low', 20, 0, 0).turn('neck', 14, 0, 0).turn('head', 17, 0, 0);
  for (const [n, s] of [['l', 1], ['r', -1]]) {
    pose.aim(`humerus_${n}`, `radius_${n}`, [s * 0.004, -0.125, -0.05], [1, 0, 0]);
    pose.lay(`radius_${n}`, `cannon_${n}`, [-s * 0.004, 0.03], 0.113, [1, 0, 0]);
    pose.lay(`cannon_${n}`, `foot_${n}`, [0, 0.02], 0.045, [1, 0, 0]);
    pose.lay(`foot_${n}`, tipOf(animal, `foot_${n}`, 0.03, 0.03), [0, 0.03], 0.015, [1, 0, 0]);
    pose.aim(`femur_${n}`, `tibia_${n}`, [s * 0.05, 0.05, 0.135], [1, s * 0.2, -s * 0.3]);
    pose.lay(`tibia_${n}`, `shank_${n}`, [s * 0.002, -0.14], 0.032, [1, s * 0.1, 0]);
    pose.lay(`shank_${n}`, `toe_${n}`, [s * 0.012, 0.115], 0.022, [1, 0, 0]);
    pose.lay(`toe_${n}`, tipOf(animal, `toe_${n}`, 0.03, 0.03), [s * 0.002, 0.04], 0.012, [1, 0, 0]);
  }
  pose.aim('tail_1', 'tail_2', [0.01, -0.02, -0.065]).lay('tail_2', 'tail_3', [0.03, -0.05], 0.024).lay('tail_3', 'tail_4', [0.05, -0.015], 0.02).lay('tail_4', 'tail_5', [0.05, 0.01], 0.018);
  pose.lay('tail_5', [0.028, 0.602, -0.168], [0.04, 0.03], 0.012);
}

/** Curled up asleep on the right side: the back bent into a ring, the nose on the hind feet, the tail round them. */
function dogCurled(pose, animal) {
  // Seen from above the spine runs round in a ring towards the left. Angles are compass directions from +z towards +x, in degrees.
  const go = (a) => [Math.sin((a * Math.PI) / 180), Math.cos((a * Math.PI) / 180)];
  /** Left side of a body that goes in direction `a` and leans over by `lean`. */
  const left = (a, lean) => { const [x, z] = go(a); const [c, s] = [Math.cos((lean * Math.PI) / 180), Math.sin((lean * Math.PI) / 180)]; return [z * c, s, -x * c]; };
  pose.root = [-0.17, 0.1 - animal.rig.place('pelvis')[1], 0.12];
  for (const [bone, child, a, y, lean] of [
    ['pelvis', 'loin', 0, 0.118, 68], ['loin', 'chest', 38, 0.12, 66], ['chest', 'neck_low', 78, 0.115, 58], ['neck_low', 'neck', 125, 0.092, 58], ['neck', 'head', 168, 0.075, 46],
    ['head', animal.skull.at(0.2, 0, -0.03), 203, 0.034, 24],
  ]) pose.lay(bone, child, go(a), y, left(a, lean));
  pose.grow('loin', 1.06).grow('chest', 1.02);
  const limbs = {
    l: { humerus: [222, 0.085], radius: [168, 0.05], cannon: [188, 0.034], foot: [200, 0.02], femur: [50, 0.112], tibia: [150, 0.05], shank: [80, 0.045], toe: [66, 0.03] },
    r: { humerus: [212, 0.034], radius: [160, 0.022], cannon: [190, 0.02], foot: [205, 0.014], femur: [55, 0.036], tibia: [146, 0.026], shank: [70, 0.02], toe: [60, 0.014] },
  };
  for (const n of ['l', 'r']) {
    const d = limbs[n];
    const side = [0.25, 1, 0];
    pose.lay(`humerus_${n}`, `radius_${n}`, go(d.humerus[0]), d.humerus[1], side).lay(`radius_${n}`, `cannon_${n}`, go(d.radius[0]), d.radius[1], side).lay(`cannon_${n}`, `foot_${n}`, go(d.cannon[0]), d.cannon[1], side);
    pose.lay(`foot_${n}`, tipOf(animal, `foot_${n}`, 0.03, 0.03), go(d.foot[0]), d.foot[1], side);
    pose.lay(`femur_${n}`, `tibia_${n}`, go(d.femur[0]), d.femur[1], side).lay(`tibia_${n}`, `shank_${n}`, go(d.tibia[0]), d.tibia[1], side).lay(`shank_${n}`, `toe_${n}`, go(d.shank[0]), d.shank[1], side);
    pose.lay(`toe_${n}`, tipOf(animal, `toe_${n}`, 0.03, 0.03), go(d.toe[0]), d.toe[1], side);
  }
  pose.lay('tail_1', 'tail_2', go(140), 0.045).lay('tail_2', 'tail_3', go(100), 0.024).lay('tail_3', 'tail_4', go(82), 0.02).lay('tail_4', 'tail_5', go(66), 0.02).lay('tail_5', [0.028, 0.602, -0.168], go(48), 0.018);
}

/** Flat on the right side, asleep. The left side is up, the legs lie to the left of where the dog would stand. */
function dogSide(pose, animal) {
  pose.root = [-0.4, -0.398, 0.0];
  pose.turn('pelvis', 0, 0, 86).turn('loin', 5, 0, 0).turn('chest', 4, 0, 0);
  pose.turn('neck_low', 14, -7, 0).turn('neck', 6, -7, 0).turn('head', -4, 2, 2);
  // Down is the right side now: directions are [away from the back, up, towards the head].
  const legs = {
    l: { humerus: [0.08, -0.004, -0.1], radius: [0.165, -0.035, 0.06], cannon: [0.07, -0.022, 0.0], foot: [0.03, -0.006, 0.014], femur: [0.115, 0.004, 0.09], tibia: [0.175, -0.045, -0.105], shank: [0.11, -0.022, 0.03], toe: [0.03, -0.004, 0.03] },
    r: { humerus: [0.085, 0.004, -0.09], radius: [0.17, 0.0, -0.01], cannon: [0.068, -0.004, -0.02], foot: [0.03, 0, 0.0], femur: [0.12, 0.006, 0.08], tibia: [0.17, -0.004, -0.13], shank: [0.112, 0.0, 0.012], toe: [0.03, 0, 0.02] },
  };
  for (const n of ['l', 'r']) {
    const up = [0.1, 1, 0];
    const d = legs[n];
    pose.aim(`humerus_${n}`, `radius_${n}`, d.humerus, up).aim(`radius_${n}`, `cannon_${n}`, d.radius, up).aim(`cannon_${n}`, `foot_${n}`, d.cannon, up).aim(`foot_${n}`, tipOf(animal, `foot_${n}`, 0.03, 0.03), d.foot, up);
    pose.aim(`femur_${n}`, `tibia_${n}`, d.femur, up).aim(`tibia_${n}`, `shank_${n}`, d.tibia, up).aim(`shank_${n}`, `toe_${n}`, d.shank, up).aim(`toe_${n}`, tipOf(animal, `toe_${n}`, 0.03, 0.03), d.toe, up);
  }
  pose.aim('tail_1', 'tail_2', [0.02, -0.03, -0.055]).aim('tail_2', 'tail_3', [0.02, -0.022, -0.055]).aim('tail_3', 'tail_4', [0.03, 0, -0.05]).aim('tail_4', 'tail_5', [0.04, 0, -0.035]).aim('tail_5', [0.028, 0.602, -0.168], [0.05, 0, -0.01]);
}

/** By kind and name: sets a pose, does not solve it. */
export const POSTURES = { cow: { lying: cattleLying }, bull: { lying: cattleLying }, calf: { lying: cattleLying }, dog: { lying: dogLying, side: dogSide, sitting: dogSitting, curled: dogCurled } };

/** @param {string} kind @param {string} name @param {import('./body.js').Animal} animal @returns {Pose} solved */
export function postureOf(kind, name, animal) {
  const pose = new Pose(animal.rig);
  POSTURES[kind][name](pose, animal);
  return pose.solve();
}
