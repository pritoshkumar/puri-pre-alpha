// Which model stands for a tree of a species: the dense crowns made for the yards of the town (src/plots/trees.js) serve for
// the trees at the landmarks and behind the beach as well; what only grows by the sea has models in src/coast/trees.js.

/** Shapes of each kind of plant by the sea. */
export const VARIANTS = 3;

/** Models in src/plots/trees.js, each with its scale; how far their leaves reach is written in SPECIES of src/coast/trees.js. */
const TOWN_TREES = Object.freeze({
  broadleaf: [['neem_1', 0.92], ['mango_1', 1], ['jackfruit_1', 1]],
  coconut: [['coconut_0', 0.93], ['coconut_1', 0.93]],
  cashew: [['mango_0', 0.7], ['mango_1', 0.7]],
});

export const protoName = (kind, variant) => `plant_${kind}_${variant}`;

/** The prototype that a plant is drawn with, and its scale. @returns {{proto: string, scale: number}} */
export function drawnAs(kind, variant, scale) {
  const models = TOWN_TREES[kind];
  if (!models) return { proto: protoName(kind, variant), scale };
  const [name, k] = models[variant % models.length];
  return { proto: `plot/${name}`, scale: scale * k };
}
