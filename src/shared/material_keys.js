// The closed list of material keys that geometry may reference, with a representative base colour.
//
// The colour is used by the CPU inspection tool and as a fallback; the physically based definition and the
// texture generator for every key live in src/materials/. Ask the integration owner before adding a key, so
// that draw calls stay bounded (geometry is merged per tile per material).
//
// `tintable: true` means the texture is near-white and the vertex tint carries the actual colour.
// `coverage`: a pane one can look through; the share of what lies behind it that it hides when seen straight on.
// `line`: not a surface. Only MeshBuilder.cable() makes geometry of it; see there.

const key = (color, use, extra = {}) => Object.freeze({ color, use, ...extra });

export const MATERIAL_KEYS = Object.freeze({
  // Walls
  plaster: key(0xe9e2d2, 'painted or limewashed cement/lime plaster', { tintable: true }),
  plaster_stained: key(0xd8cfbd, 'plaster with monsoon streaking, peeling and damp', { tintable: true }),
  concrete: key(0xa9a59b, 'exposed cement concrete, sunshades, slabs, columns'),
  brick: key(0xa5583f, 'exposed burnt-clay brickwork'),
  laterite: key(0x9a5a3c, 'dressed laterite blocks'),
  tile_wall: key(0xded8cc, 'glazed ceramic facade tile', { tintable: true }),

  // Temple masonry
  stone_khondalite: key(0xb39a78, 'weathered khondalite ashlar of the great temples'),
  stone_carved: key(0xa98f6e, 'densely carved khondalite surface'),
  stone_chlorite: key(0x4a4d4a, 'dark polished chlorite (pillar, door frames)'),
  temple_limewash: key(0xefe9da, 'limewashed temple masonry', { tintable: true }),

  // Roofs
  roof_terrace: key(0xb3aa9b, 'flat cement terrace'),
  roof_tile: key(0x9c4f35, 'country or Mangalore clay tile'),
  roof_thatch: key(0x8d7a55, 'straw thatch'),
  metal_sheet: key(0x9fa6aa, 'corrugated galvanised or painted sheet', { tintable: true }),

  // Joinery, metal, cloth, signs
  wood: key(0x6f4d33, 'timber, unpainted or varnished'),
  wood_painted: key(0xf2f2f2, 'painted timber doors, shutters, carts', { tintable: true }),
  metal_painted: key(0xf2f2f2, 'painted steel: grilles, railings, poles, vehicles frames', { tintable: true }),
  metal_bare: key(0x8f9294, 'galvanised or stainless steel'),
  metal_gilt: key(0xc9a04e, 'gilded or brass-like metal: finials, Nila Chakra'),
  shutter: key(0xb9bec0, 'rolling shop shutter', { tintable: true }),
  glass: key(0x39464a, 'window glass seen from outside in daylight'),
  glass_clear: key(0x39464a, 'panes of vehicles: one looks through them, more or less; two-sided', { doubleSided: true, coverage: 0.22 }),
  interior_dark: key(0x2a2622, 'shaded room interior seen through an opening'),
  fabric: key(0xf0f0f0, 'awnings, flags, hung cloth, tarpaulin; two-sided', { tintable: true, doubleSided: true }),
  cotton: key(0xf0f0f0, 'clothes: plain woven cotton, saris, lungis; two-sided', { tintable: true, doubleSided: true }),
  skin: key(0xf2f2f2, 'skin of people', { tintable: true }),
  hair: key(0xf2f2f2, 'hair and beards; strands run along v', { tintable: true }),
  sign: key(0xf4f1e6, 'sign faces; UVs address the shared sign atlas, not metres', { atlas: 'signage' }),
  goods: key(0xffffff, 'market goods in shops and on carts', { tintable: true }),
  plastic: key(0xf0f0f0, 'water tanks, crates, bins, chairs', { tintable: true }),
  rubber: key(0x26262a, 'tyres, thick cables near the eye'),
  cable: key(0xffffff, 'overhead wires, strings, everything long and thinner than a finger', { tintable: true, line: true }),
  car_paint: key(0xffffff, 'vehicle body paint', { tintable: true }),

  // Ground
  asphalt: key(0x55554f, 'bituminous carriageway'),
  concrete_road: key(0x9b978d, 'cement concrete street or lane'),
  paver: key(0xa7988a, 'interlocking concrete paver blocks'),
  stone_paving: key(0xb5a68f, 'cut stone flags (plazas, ghats, temple surrounds)'),
  kerb: key(0xc9c6bd, 'precast kerb stones', { tintable: true }),
  road_paint: key(0xe8e6dc, 'thermoplastic road markings', { tintable: true }),
  earth: key(0xb39b78, 'compacted sandy soil and dust'),
  sand_dry: key(0xc8ab88, 'dry beach sand'),
  sand_rippled: key(0xc8ab88, 'dry beach sand with wind ripples, where few people walk'),
  sand_wet: key(0xa08a66, 'wet foreshore sand'),
  grass: key(0x7f8a4e, 'dry coastal grass'),
  grit: key(0xaa9a80, 'loose sand, gravel, cracks, leaves and paper lying on the ground: flat cards a few millimetres above it, alpha-tested', { alphaTest: true }),
  rail_ballast: key(0x7b7268, 'track ballast'),

  // Vegetation and water
  bark: key(0x6b5a48, 'tree trunks and branches'),
  leaf: key(0x5d7a3a, 'broadleaf foliage cards; two-sided, alpha-tested', { tintable: true, doubleSided: true, alphaTest: true }),
  frond: key(0x6f8a3f, 'palm fronds and casuarina needles; two-sided, alpha-tested', { tintable: true, doubleSided: true, alphaTest: true }),
  water_tank: key(0x414f38, 'still water of sacred tanks and ponds'),
  water_sea: key(0x3f7683, 'sea surface'),
});

/**
 * Materials of the surface pilot (src/shared/pilot.js), kept apart because nothing else may use them: their maps are read from
 * assets/surface-pilot, see src/materials/pilot.js. They come after all others, whose numbers stay as they are.
 */
export const PILOT_KEYS = Object.freeze({
  pilot_shoulder: key(0xa88b68, 'dusty earth with patches of gravel beside the pilot street'),
  pilot_edge: key(0xa59076, 'ragged edge of that earth on the concrete: a flat strip just above it, alpha-tested', { alphaTest: true }),
  pilot_stone: key(0x887c67, 'weathered khondalite slabs: the steps of the Aruna pillar'),
  pilot_scene_pot: key(0xffffff,'CC0 scene trial pot',{doubleSided:true}),
  pilot_scene_broad: key(0xffffff,'CC0 scene trial broad leaves',{doubleSided:true,alphaTest:true}),
  pilot_scene_flower: key(0xffffff,'CC0 scene trial flower geometry',{doubleSided:true,alphaTest:true}),
  pilot_scene_book_stock: key(0xffffff,'CC0 real stock books one shelf',{doubleSided:true}),
  pilot_aruna_chlorite_v3: key(0x353a35,'original chlorite structure and band visual trial',{doubleSided:true}),
  pilot_bazaar_clay: key(0xe5dfd6,'original matte earthenware of one modelled Ananda serving stand',{tintable:true}),
  pilot_coconut_frond: key(0xffffff,'original coconut trial cutout fronds, two explicitly modelled trees only',{doubleSided:true,alphaTest:true}),
  pilot_coconut_solid: key(0xffffff,'original coconut trial bark, fruit and stem atlas',{doubleSided:true}),
  pilot_banyan_v2_bark: key(0xffffff,'original banyan bark single modelled site'),
  pilot_banyan_v2_leaf: key(0xffffff,'original banyan leaf cutout single modelled site',{doubleSided:true,alphaTest:true}),
  pilot_pump_galvanized: key(0xffffff,'original static hand-pump galvanized on one existing modelled site',{doubleSided:true}),
  pilot_pump_painted: key(0xffffff,'original static hand-pump painted on one existing modelled site',{doubleSided:true}),
  pilot_pump_dark: key(0xffffff,'original static hand-pump dark on one existing modelled site',{doubleSided:true}),
});

export const isMaterialKey = (k) => Object.hasOwn(MATERIAL_KEYS, k) || Object.hasOwn(PILOT_KEYS, k);
