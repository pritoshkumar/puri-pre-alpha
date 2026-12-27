// Wording of every notice and gate name on a landmark, in one place so that it can be checked and corrected.
//
// The ENGLISH text states a sourced rule or a fact about this model. The ODIA text is our own draft: no fluent reader has
// checked it, and it must not be shown as final before that (orStatus). That a board with this text stands at the spot is
// modelled; the real temple has its own notices.

const DRAFT = 'draft: not yet checked by a fluent reader';

const ENTRY_RULE = Object.freeze({
  url: 'https://odishatourism.gov.in/en/dos-donts',
  publisher: 'Odisha Tourism, Government of Odisha',
  read: '2026-12-24',
  quote: 'Some temples, including the Jagannath Temple in Puri, restrict entry to non-Hindus. Please respect these traditions.',
});

const notice = (en, or, source = null) => Object.freeze({ en: Object.freeze(en), or: Object.freeze(or), orStatus: DRAFT, source });

export const NOTICES = Object.freeze({
  /** Outside each open gate of the outer wall. */
  outerGate: notice(
    [
      'SHREE JAGANNATH TEMPLE',
      'The real temple restricts entry to non-Hindus. Please respect this.',
      'This is only a model. It gives no permission, and implies no right, to enter the real temple.',
      'The court behind this gate is modelled, not surveyed. On foot only.',
    ],
    [
      'ଶ୍ରୀ ଜଗନ୍ନାଥ ମନ୍ଦିର',
      'ପ୍ରକୃତ ମନ୍ଦିରରେ ଅଣହିନ୍ଦୁଙ୍କ ପ୍ରବେଶ ଉପରେ କଟକଣା ଅଛି। ଦୟାକରି ଏହାକୁ ସମ୍ମାନ କରନ୍ତୁ।',
      'ଏହା କେବଳ ଏକ ନମୁନା। ଏହା ପ୍ରକୃତ ମନ୍ଦିରରେ ପ୍ରବେଶର ଅନୁମତି କିମ୍ବା ଅଧିକାର ଦିଏ ନାହିଁ।',
      'ଏହି ଦ୍ୱାର ପଛର ପ୍ରାଙ୍ଗଣ ଏକ ନମୁନା, ମାପ ଅନୁଯାୟୀ ନୁହେଁ। କେବଳ ଚାଲିକରି ଯାଆନ୍ତୁ।',
    ],
    ENTRY_RULE,
  ),
  /** On each closed gate of the inner wall. */
  innerGate: notice(
    ['CLOSED', 'Behind this gate only the outside of the towers and halls is modelled.'],
    ['ବନ୍ଦ', 'ଏହି ଦ୍ୱାର ପଛରେ ଥିବା ମନ୍ଦିର ଓ ମଣ୍ଡପଗୁଡ଼ିକର କେବଳ ବାହାର ଅଂଶ ଦର୍ଶାଯାଇଛି।'],
  ),
  gundicha: notice(
    ['CLOSED', 'Only the outside of Shree Gundicha Temple is modelled.'],
    ['ବନ୍ଦ', 'ଶ୍ରୀ ଗୁଣ୍ଡିଚା ମନ୍ଦିରର କେବଳ ବାହାର ଅଂଶ ଦର୍ଶାଯାଇଛି।'],
  ),
  swargadwar: notice(
    ['SWARGADWAR', 'Cremation ground. Only the wall and the roofs behind it are modelled.'],
    ['ସ୍ୱର୍ଗଦ୍ୱାର', 'ଶ୍ମଶାନ। କେବଳ ପାଚେରି ଓ ତା ପଛର ଛାତଗୁଡ଼ିକ ଦର୍ଶାଯାଇଛି।'],
  ),
  tank: notice(['CLOSED', 'Only the outside of the island temple is modelled.'], ['ବନ୍ଦ', 'ଦ୍ୱୀପ ମନ୍ଦିରର କେବଳ ବାହାର ଅଂଶ ଦର୍ଶାଯାଇଛି।']),
  station: notice(
    ['STATION UNDER RECONSTRUCTION', 'Simplified model of a building site, not the finished design.'],
    ['ଷ୍ଟେସନର ପୁନର୍ନିର୍ମାଣ ଚାଲିଛି', 'ଏହା ନିର୍ମାଣ ସ୍ଥଳର ଏକ ସରଳ ନମୁନା।'],
  ),
});

/**
 * Names of the four outer gates by side. Which is which: temple administration page (search excerpt), a doctoral thesis, two
 * news reports and two guides agree; OSM's points put the tiger in the north and the elephant in the west. Both are recorded in
 * docs/references/landmarks.md.
 */
export const GATE_NAMES = Object.freeze({
  orStatus: DRAFT, // not painted anywhere
  east: Object.freeze({ en: 'Lion Gate (Singhadwara)', or: 'ସିଂହଦ୍ୱାର' }),
  south: Object.freeze({ en: 'Horse Gate (Aswadwara)', or: 'ଅଶ୍ୱଦ୍ୱାର' }),
  west: Object.freeze({ en: 'Tiger Gate (Vyaghradwara)', or: 'ବ୍ୟାଘ୍ରଦ୍ୱାର' }),
  north: Object.freeze({ en: 'Elephant Gate (Hastidwara)', or: 'ହସ୍ତୀଦ୍ୱାର' }),
});
