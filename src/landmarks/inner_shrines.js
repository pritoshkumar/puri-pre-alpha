// The four lesser temples inside the inner wall whose identity, size and form are described in print. Which of them stands where
// comes from the 1910 plan (LESSER in temple_group.js); neither place, size, height nor solid is changed here. Exteriors only.
//
//   published  Vimala: five wall divisions carried on into the spire, seven bhumi cushions on the corners, four small spires on
//              each side (Mahapatra, Odisha Review, Sept-Oct 2005). Surya: seven divisions, sapta-ratha (Odisha Review, April 2005).
//              Narasimha: one tower of five divisions (Odisha Review, Dec 2005).
//   modelled   the curve of all four spires, depth of the divisions, where the small spires begin and end, number of courses, storeys
//              of all but Vimala. The divisions of Lakshmi are not known to us; its older plan with three is kept.
//   open       Narasimha is said to face east, the older model faces west; Lakshmi is given as 40 ft in one source and 45 ft in
//              another. Both are left as they were.

/**
 * Width of a spire as a share of its foot: nearly upright low down, bending in more and more, with a rounded shoulder. Foot and
 * shoulder are as wide as those of the plain small tower (rekhaLevels in kalinga.js), so that the crown fits as before.
 */
export function shrineProfile(t) {
  return (1 - 0.38 * t ** 2.1) * (1 - 0.07 * Math.max(0, (t - 0.88) / 0.12) ** 2);
}

const spire = (more) => Object.freeze({ profileWidth: shrineProfile, courses: 2, topLod: 1, ...more });

export const NAMED_SHRINES = Object.freeze({
  vimala: spire({ plan: 'pancha', bhumis: 7, courses: 1, miniatures: Object.freeze({ spans: Object.freeze([[0.02, 0.42], [0.45, 0.8]]) }) }),
  lakshmi: spire({ plan: 'tri' }),
  surya: spire({ plan: 'sapta' }),
  narasimha: spire({ plan: 'pancha' }),
});
