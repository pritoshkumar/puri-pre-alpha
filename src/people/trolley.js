// A suitcase on wheels: where it is beside or behind whoever it belongs to. Metres, in the frame of the person.

/** `stands`, `rolls`: its wheels while the owner waits and while he walks; `lean`: degrees towards him while it rolls. */
export const TROLLEY = Object.freeze({ height: 1, stands: Object.freeze([-0.38, 0, 0.3]), rolls: Object.freeze([-0.3, 0, -0.86]), lean: 44 });

/** Matrix of the suitcase, 0 standing .. 1 rolling, row-major 3 x 4. */
export function trolleyMatrix(share, out = new Float64Array(12)) {
  const a = (TROLLEY.lean * share * Math.PI) / 180;
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const at = [0, 1, 2].map((k) => TROLLEY.stands[k] + (TROLLEY.rolls[k] - TROLLEY.stands[k]) * share);
  out.set([1, 0, 0, at[0], 0, c, -s, at[1], 0, s, c, at[2]]);
  return out;
}
