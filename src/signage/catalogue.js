// Text that may appear on public signs, with the provenance of every string.
//
// `text` is evidence: the exact code points published on the cited page (read 2026-12-24).
// That a sign with this text stands at any particular spot, its colours, size and bilingual layout are all MODELLED;
// `buildSign` stamps that on every sign it makes. Spelling is kept as published, not normalised (see `note`).
// orStatus: what is known about the Odia wording beyond that it was copied; no fluent reader has checked any of it.

const TEMPLE_PAGE = 'https://puri.odisha.gov.in/tourism/tourist-places/shree-jagannath-temple';
const STAY_PAGE = 'https://puri.odisha.gov.in/tourism/accommodation';
const TEMPLE_PAGE_EN = 'https://puri.odisha.gov.in/en/tourism/tourist-places/shree-jagannath-temple';
const STAY_PAGE_EN = 'https://puri.odisha.gov.in/en/tourism/accommodation';

const entry = (e) => Object.freeze({ ...e, orStatus: 'copied from the cited page, not checked by a fluent reader' });
const freeze = (trades) => Object.freeze(Object.fromEntries(Object.entries(trades).map(([trade, words]) => [trade, Object.freeze(words.map(entry))])));

/**
 * Words on shop boards (boards.js): ordinary words for goods and services, never a name. Each string was read on the page given, with
 * exactly these code points and without a case ending (25 December 2026; quotations in docs/references/signage.md). The pages prove
 * spelling and meaning, not that sign painters in Puri prefer the word. `en` is our English for it, MODELLED.
 */
export const SHOP_WORDS = freeze({
  general: [
    { or: 'ତେଜରାତି ଦୋକାନ', en: 'Grocery store', orSrc: 'https://www.dharitri.com/foreign-liquor-seized-from-tejarati-shop-one-arrested/' },
  ],
  sweets: [
    { or: 'ମିଠା ଦୋକାନ', en: 'Sweet shop', orSrc: 'https://nandighoshatv.com/sweet-lovers-beware-raids-at-popular-sweet-shops-food-worth-lakhs-destroyed/' },
    { or: 'ମିଠା', en: 'Sweets', orSrc: 'https://or.wikipedia.org/wiki/%E0%AC%96%E0%AC%9C%E0%AC%BE' },
  ],
  khaja: [
    { or: 'ଖଜା', en: 'Khaja', orSrc: 'https://or.wikipedia.org/wiki/%E0%AC%96%E0%AC%9C%E0%AC%BE' },
    { or: 'ମିଠା ଦୋକାନ', en: 'Sweet shop', orSrc: 'https://nandighoshatv.com/sweet-lovers-beware-raids-at-popular-sweet-shops-food-worth-lakhs-destroyed/' },
  ],
  tea: [
    { or: 'ଚା ଦୋକାନ', en: 'Tea stall', orSrc: 'https://www.dharitri.com/serial-theft-in-badadumbula-village-temple-treasury-not-even-spared/' },
    { or: 'ଜଳଖିଆ', en: 'Snacks', orSrc: 'https://rbi.org.in/' },
  ],
  puja: [
    { or: 'ପୂଜା ସାମଗ୍ରୀ', en: 'Puja items', orSrc: 'https://or.wikipedia.org/wiki/%E0%AC%A8%E0%AC%BE%E0%AC%97_%E0%AC%9A%E0%AC%A4%E0%AD%81%E0%AC%B0%E0%AD%8D%E0%AC%A5%E0%AD%80' },
  ],
  garlands: [
    { or: 'ଫୁଲ ଦୋକାନ', en: 'Flower shop', orSrc: 'https://www.dharitri.com/%E0%AC%AD%E0%AD%81%E0%AC%AC%E0%AC%A8%E0%AD%87%E0%AC%B6%E0%AD%8D%E0%AD%B1%E0%AC%B0-%E0%AC%AB%E0%AD%81%E0%AC%B2-%E0%AC%A6%E0%AD%8B%E0%AC%95%E0%AC%BE%E0%AC%A8/' },
    { or: 'ଫୁଲମାଳ', en: 'Flower garlands', orSrc: 'https://or.wikipedia.org/wiki/%E0%AC%9A%E0%AC%A8%E0%AD%8D%E0%AC%A6%E0%AC%A8_%E0%AC%AF%E0%AC%BE%E0%AC%A4%E0%AD%8D%E0%AC%B0%E0%AC%BE' },
  ],
  textiles: [
    { or: 'ଶାଢ଼ୀ', en: 'Sarees', orSrc: 'https://en.wiktionary.org/wiki/%E0%AC%B6%E0%AC%BE%E0%AC%A2%E0%AC%BC%E0%AD%80#Odia' },
    { or: 'ହସ୍ତତନ୍ତ ବସ୍ତ୍ର', en: 'Handloom cloth', orSrc: 'https://or.wikipedia.org/wiki/%E0%AC%B8%E0%AC%AE%E0%AD%8D%E0%AC%AC%E0%AC%B2%E0%AC%AA%E0%AD%81%E0%AC%B0_%E0%AC%9C%E0%AC%BF%E0%AC%B2%E0%AD%8D%E0%AC%B2%E0%AC%BE' },
  ],
  applique: [
    { or: 'ଚାନ୍ଦୁଆ କାମ', en: 'Applique work', orSrc: 'https://puri.odisha.gov.in/tourism/tourist-places/pipili' },
    { or: 'ଚାନ୍ଦୁଆ', en: 'Applique', orSrc: 'https://or.wikipedia.org/wiki/%E0%AC%9A%E0%AC%BE%E0%AC%A8%E0%AD%8D%E0%AC%A6%E0%AD%81%E0%AC%86' },
  ],
  crafts: [
    { or: 'ହସ୍ତଶିଳ୍ପ', en: 'Handicrafts', orSrc: 'https://puri.odisha.gov.in/tourism/tourist-places/raghurajpur' },
    { or: 'ପଟ୍ଟଚିତ୍ର', en: 'Pattachitra', orSrc: 'https://puri.odisha.gov.in/tourism/tourist-places/raghurajpur' },
  ],
  shells: [
    { or: 'ଶଙ୍ଖ ଓ ଶାମୁକା ଦୋକାନ', en: 'Conch and shell shop', orSrc: 'https://or.wikipedia.org/wiki/%E0%AC%97%E0%AD%8B%E0%AC%AA%E0%AC%BE%E0%AC%B3%E0%AC%AA%E0%AD%81%E0%AC%B0_%E0%AC%AC%E0%AD%87%E0%AC%B3%E0%AC%BE%E0%AC%AD%E0%AD%82%E0%AC%AE%E0%AC%BF' },
    { or: 'ଶଙ୍ଖ', en: 'Conch shells', orSrc: 'https://or.wiktionary.org/wiki/%E0%AC%B6%E0%AC%99%E0%AD%8D%E0%AC%96' },
  ],
  brass: [
    { or: 'କଂସା ପିତ୍ତଳ ବାସନ', en: 'Brass and bell metal', orSrc: 'https://or.wikipedia.org/wiki/%E0%AC%93%E0%AC%A1%E0%AC%BC%E0%AC%BF%E0%AC%B6%E0%AC%BE%E0%AC%B0_%E0%AC%95%E0%AC%82%E0%AC%B8%E0%AC%BE_%E0%AC%93_%E0%AC%AA%E0%AC%BF%E0%AC%A4%E0%AD%8D%E0%AC%A4%E0%AC%B3%E0%AC%95%E0%AC%BE%E0%AC%AE' },
    { or: 'ପିତ୍ତଳ', en: 'Brass', orSrc: 'https://or.wiktionary.org/wiki/%E0%AC%AA%E0%AC%BF%E0%AC%A4%E0%AD%8D%E0%AC%A4%E0%AC%B3' },
  ],
  bangles: [
    { or: 'ଚୁଡ଼ି', en: 'Bangles', orSrc: 'https://or.wiktionary.org/wiki/%E0%AC%9A%E0%AD%81%E0%AC%A1%E0%AC%BC%E0%AC%BF' },
  ],
  fruit: [
    { or: 'ଫଳ ଦୋକାନ', en: 'Fruit shop', orSrc: 'https://www.dharitri.com/food-safety-department-conducts-raids-in-junagadh-city/' },
    { or: 'ଫଳ', en: 'Fruits', orSrc: 'https://or.wikipedia.org/wiki/%E0%AC%AA%E0%AC%BE%E0%AC%87%E0%AC%B0%E0%AC%BF%E0%AC%A1%E0%AC%95%E0%AD%8D%E0%AC%B8%E0%AC%BF%E0%AC%A8' },
  ],
  vegetables: [
    { or: 'ପନିପରିବା', en: 'Vegetables', orSrc: 'https://or.wikipedia.org/wiki/%E0%AC%AA%E0%AC%BE%E0%AC%87%E0%AC%B0%E0%AC%BF%E0%AC%A1%E0%AC%95%E0%AD%8D%E0%AC%B8%E0%AC%BF%E0%AC%A8' },
    { or: 'ପରିବା', en: 'Vegetables', orSrc: 'https://rbi.org.in/' },
  ],
  drinks: [
    { or: 'ଥଣ୍ଡା ପାନୀୟ', en: 'Cold drinks', orSrc: 'https://www.dharitri.com/cold-drink-with-chips-health-risk-summer/' },
    { or: 'ଫଳରସ', en: 'Fruit juice', orSrc: 'https://or.wikipedia.org/wiki/%E0%AC%9C%E0%AD%8D%E0%AD%B1%E0%AC%B0' },
  ],
  medicine: [
    { or: 'ଔଷଧ ଦୋକାନ', en: 'Medicine shop', orSrc: 'https://rbi.org.in/' },
    { or: 'ଔଷଧ', en: 'Medicines', orSrc: 'https://en.wiktionary.org/wiki/%E0%AC%94%E0%AC%B7%E0%AC%A7#Odia' },
  ],
  stationery: [
    { or: 'ବହି ଦୋକାନ', en: 'Book shop', orSrc: 'https://www.dharitri.com/new-initiative-for-the-convenience-of-traders-modern-daily-market-inaugurated/' },
    { or: 'ବହି', en: 'Books', orSrc: 'https://rbi.org.in/' },
  ],
  tailor: [
    { or: 'ଦରଜୀ', en: 'Tailor', orSrc: 'https://or.wiktionary.org/wiki/%E0%AC%A6%E0%AC%B0%E0%AC%9C%E0%AD%80' },
  ],
  garments: [
    { or: 'ଲୁଗା ଦୋକାନ', en: 'Cloth store', orSrc: 'https://rbi.org.in/' },
    { or: 'ପୋଷାକ', en: 'Garments', orSrc: 'https://puri.odisha.gov.in/tourism/tourist-places/pipili' },
  ],
  footwear: [
    { or: 'ଜୋତା', en: 'Footwear', orSrc: 'https://rbi.org.in/' },
  ],
  mobile: [
    { or: 'ମୋବାଇଲ ଫୋନ', en: 'Mobile phones', orSrc: 'https://nandighoshatv.com/malkangiri-mobile-loot/' },
  ],
  travel: [
    { or: 'ଟିକେଟ କାଉଣ୍ଟର', en: 'Ticket counter', orSrc: 'https://www.dharitri.com/chief-minister-inaugurates-lamtaput-bus-stand/' },
    { or: 'ଟିକେଟ', en: 'Tickets', orSrc: 'https://rbi.org.in/' },
  ],
  meals: [
    { or: 'ନିରାମିଷ ଭୋଜନ', en: 'Vegetarian meals', orSrc: 'https://or.wikipedia.org/wiki/%E0%AC%B8%E0%AD%8D%E0%AD%B1%E0%AC%B0%E0%AD%8D%E0%AC%A3%E0%AD%8D%E0%AC%A3_%E0%AC%AE%E0%AC%A8%E0%AD%8D%E0%AC%A6%E0%AC%BF%E0%AC%B0' },
  ],
  lodging: [
    { or: 'ଧର୍ମଶାଳା', en: 'Dharmashala', orSrc: 'https://puri.odisha.gov.in/tourism/accommodation' },
    { or: 'ହୋଟେଲ', en: 'Hotel', orSrc: 'https://puri.odisha.gov.in/tourism/accommodation' },
  ],
  studio: [
    { or: 'ଫଟୋ', en: 'Photo studio', orSrc: 'https://or.wiktionary.org/wiki/%E0%AC%AB%E0%AC%9F%E0%AD%8B' },
  ],
  dance: [
    { or: 'ଓଡ଼ିଶୀ ନୃତ୍ୟ', en: 'Odissi dance', orSrc: 'https://or.wikipedia.org/wiki/%E0%AC%93%E0%AC%A1%E0%AC%BC%E0%AC%BF%E0%AC%B6%E0%AD%80' },
  ],
  dentist: [
    { or: 'ଦନ୍ତ ଚିକିତ୍ସାଳୟ', en: 'Dental clinic', orSrc: 'https://or.wikipedia.org/wiki/%E0%AC%AB%E0%AC%BE%E0%AC%A4%E0%AC%BF%E0%AC%AE%E0%AC%BE_%E0%AC%9C%E0%AC%BF%E0%AC%A8%E0%AD%8D%E0%AC%A8%E0%AC%BE' },
    { or: 'ଦାନ୍ତ ଡାକ୍ତର', en: 'Dentist', orSrc: 'https://nandighoshatv.com/dentaldoctors-dentalregulations-healthcarenews-odishanews-breakingnews/' },
  ],
});

/**
 * en: English line. enSrc 'official' means the cited page uses that wording; 'modelled' means our transliteration.
 */
export const STRINGS = Object.freeze({
  puri: entry({ or: 'ପୁରୀ', orSrc: TEMPLE_PAGE, en: 'PURI', enSrc: 'official', enUrl: TEMPLE_PAGE_EN }),
  jagannath_temple: entry({
    or: 'ଶ୍ରୀ ଜଗନ୍ନାଥ ମନ୍ଦିର', orSrc: TEMPLE_PAGE, en: 'SHREE JAGANNATH TEMPLE', enSrc: 'official', enUrl: TEMPLE_PAGE_EN,
  }),
  bada_danda: entry({
    or: 'ବଡ ଦାଣ୍ଡ', orSrc: STAY_PAGE, en: 'GRAND ROAD', enSrc: 'official', enUrl: STAY_PAGE_EN,
    note: 'The page writes plain DDA (U+0B21). The dotted form U+0B5C is also seen for this word and shapes correctly here; '
      + 'which one to paint is for a fluent reader to confirm, not for code to change.',
  }),
  gundicha_temple: entry({
    or: 'ଶ୍ରୀ ଗୁଣ୍ଡିଚା ମନ୍ଦିର', orSrc: STAY_PAGE, en: 'SHREE GUNDICHA TEMPLE', enSrc: 'official', enUrl: STAY_PAGE_EN,
    note: 'Taken from a longer address line ("near Shree Gundicha Temple").',
  }),
  railway_station: entry({
    or: 'ପୁରୀ ରେଳ ସ୍ଟେଶନ', orSrc: TEMPLE_PAGE, en: 'PURI RAILWAY STATION', enSrc: 'modelled',
    note: 'Taken from a longer line giving the distance from the temple.',
  }),
  chakratirtha_road: entry({
    or: 'ଚକ୍ର ତୀର୍ଥ ରୋଡ', orSrc: STAY_PAGE, en: 'CHAKRA TIRTHA ROAD', enSrc: 'modelled',
    note: 'Taken from a longer address line.',
  }),
});
