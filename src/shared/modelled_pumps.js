// The hand pumps beside lanes and in yards are MODELLED: chance has put them there, no map shows one. Whoever opens the page may
// leave them out by its address:
//
//   (nothing)             the pumps stand as they always did
//   ?modelled-pumps=off   none of the modelled pumps: neither seen nor solid, and the ground is not wet from them
//
// It says nothing about where there are pumps in Puri. Wells and taps stay, mapped or modelled. The plans do not know of it: the
// place of a pump stays empty, so everything else stands where it always does. It goes before ?pump=trial.

/** @param {string} [search] of the address of the page or of a helper @returns {boolean} are the modelled pumps left out? */
export const withoutModelledPumps = (search = '') => new URLSearchParams(search).get('modelled-pumps') === 'off';
