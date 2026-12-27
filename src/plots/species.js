// Sizes and colours of the trees and shrubs of yards, corners and vacant ground.
//
// Sizes are those of trees in towns, below what the species can reach in the open; sources in docs/references/plots.md. They
// describe a species and never a real tree.

/**
 * Sizes at scale 1 in metres. `base`: lowest foliage; `crown`: radius of the crown; `trunk`: radius of what is solid, up to
 * the height `solid`, in a clump that of all its stems together; `scale`: range in which it is planted; `variants`: how many
 * shapes there are. `tall` ones are drawn as copies of a prototype, sway in the wind and can be seen from afar; everything else
 * becomes a part of the ground it stands on.
 */
export const SPECIES = Object.freeze({
  neem: { tall: true, height: 9.6, base: 2.55, crown: 3.9, trunk: 0.21, solid: 2.4, variants: 2, scale: [0.72, 1.18] },
  mango: { tall: true, height: 8.2, base: 2.2, crown: 3.9, trunk: 0.26, solid: 2, variants: 2, scale: [0.72, 1.2] },
  jackfruit: { tall: true, height: 8.6, base: 2.3, crown: 2.6, trunk: 0.19, solid: 2.4, variants: 2, scale: [0.75, 1.15] },
  peepal: { tall: true, height: 11.5, base: 3.1, crown: 5, trunk: 0.46, solid: 2.6, variants: 1, scale: [0.78, 1.12] },
  banyan: { tall: true, height: 9.8, base: 2.9, crown: 6, trunk: 0.74, solid: 2.6, variants: 1, scale: [0.78, 1.05] },
  ashoka: { tall: true, height: 8.5, base: 1.5, crown: 0.95, trunk: 0.09, solid: 1.6, variants: 1, scale: [0.55, 1.15] },
  drumstick: { tall: true, height: 6, base: 2.4, crown: 1.9, trunk: 0.1, solid: 2.6, variants: 2, scale: [0.75, 1.2] },
  papaya: { height: 3.5, base: 1.7, crown: 1.15, trunk: 0.075, solid: 2.3, variants: 3, scale: [0.7, 1.2] },
  banana: { height: 3.3, base: 0, crown: 1.5, trunk: 0.51, solid: 1.5, variants: 3, scale: [0.75, 1.15] },
  coconut: { tall: true, height: 13, base: 5.8, crown: 4, trunk: 0.17, solid: 2.6, variants: 2, scale: [0.7, 1.15] },
  kaniara: { height: 3.5, base: 0.4, crown: 1.35, trunk: 0.1, solid: 1.1, variants: 3, scale: [0.7, 1.2] },
  hibiscus: { height: 1.8, base: 0.1, crown: 0.85, trunk: 0, solid: 0, variants: 3, scale: [0.7, 1.25] },
  bougainvillea: { height: 2.9, base: 1.1, crown: 1.5, trunk: 0, solid: 0, variants: 3, scale: [0.8, 1.2] },
  bush: { height: 1.2, base: 0, crown: 0.8, trunk: 0, solid: 0, variants: 4, scale: [0.6, 1.4] },
  arakha: { height: 1.35, base: 0, crown: 0.6, trunk: 0, solid: 0, variants: 2, scale: [0.6, 1.3] },
  weeds: { height: 0.4, base: 0, crown: 0.4, trunk: 0, solid: 0, variants: 4, scale: [0.6, 1.5] },
  grass: { height: 0.65, base: 0, crown: 0.45, trunk: 0, solid: 0, variants: 3, scale: [0.6, 1.4] },
});

/** Two thirds of one colour and one third of another. */
export const mix3 = (a, b) => [16, 8, 0].reduce((out, k) => out | (Math.round((((a >> k) & 255) * 2 + ((b >> k) & 255)) / 3) << k), 0);

/** Tints of leaves; the textures are near white. Dark enough for what leaves really send back of the light. */
export const GREEN = Object.freeze({
  neem: [0x727d63, 0x69755c, 0x7a8569, 0x6f7a60], mango: [0x667359, 0x5f6b53, 0x6f7c60, 0x6a775b], young: 0x7d7752,
  jackfruit: [0x67755a, 0x707e61, 0x5f6c52], peepal: [0x768164, 0x6d795e, 0x7e896c], banyan: [0x6c795d, 0x647157, 0x748265],
  ashoka: [0x637255, 0x59674d, 0x6e7d5f], drumstick: [0x7a8467, 0x717a5f, 0x838b6e], papaya: [0x6b7c52, 0x75875a, 0x5f6f49],
  banana: [0x758854, 0x687c4b, 0x7e905b, 0x6f824e], coconut: [0x727c54, 0x64704b, 0x7b835a], hibiscus: [0x677657, 0x5e6c4f, 0x738262], kaniara: [0x6c7a5b, 0x637053, 0x778565],
  bougainvillea: [0x6a7b55, 0x74845d, 0x5d6c49], bush: [0x737a56, 0x666d4c, 0x7f8460, 0x857f5e], arakha: [0x7e8873, 0x737d68, 0x8b917c],
  weeds: [0x758053, 0x66724b, 0x84845b, 0x8e835f], grass: [0x8e875a, 0x7d8250, 0x9d8e64, 0x707b48], hedge: [0x616c53, 0x565f48, 0x6c765b],
});
export const BARK = Object.freeze({ neem: 0xb8a896, mango: 0x9c8f82, jackfruit: 0xb5a690, peepal: 0xd9d2c6, banyan: 0xc9bfb0, ashoka: 0xb0a596, drumstick: 0xd8cfbe, coconut: 0xd3cabb, bougainvillea: 0xb7a48c, bush: 0xb09a80 });
