// The content generators the world is made of. Loaded one by one, so that a missing or damaged one is reported by its name.
// Nothing is substituted: tools may go on without it, the page does not open the town (see src/stream/worker.js).

/** @typedef {import('../shared/colliders.js').Collider} Collider */
/** @typedef {{parts: import('../shared/mesh_builder.js').MeshPart[], colliders: Collider[], instances: any[], labels: any[]}} Built */

const SOURCES = Object.freeze({
  buildBuilding: () => import('../arch/index.js'),
  profileOf: () => import('../arch/index.js'),
  buildGround: () => import('../ground/index.js'),
  buildLandmark: () => import('../landmarks/index.js'),
  buildBarrier: () => import('../street/index.js'),
  furnish: () => import('../street/index.js'),
  buildPlots: () => import('../plots/index.js'),
  plotsOf: () => import('../plots/index.js'),
  roomFor: () => import('../plots/index.js'),
  corridorOf: () => import('../ground/index.js'),
  createTown: () => import('../arch/index.js'),
});

/** Modules that bring things which stand in many places: name -> (lod) => MeshPart[], with the strength of the wind in it unless they say it themselves. */
const PROTOTYPES = Object.freeze([
  { load: () => import('../coast/index.js'), sway: 1 },
  { load: () => import('../street/index.js'), sway: 0 },
  { load: () => import('../plots/index.js'), sway: 0 },
]);

const nothing = () => ({ parts: [], colliders: [], instances: [], labels: [] });
/** What takes the place of a missing function that does not build anything. */
const WITHOUT = { corridorOf: () => null, createTown: () => null, profileOf: () => ({}), plotsOf: () => ({ outlines: [] }), roomFor: () => true };

/**
 * @returns {Promise<{modules: Record<string, any>, missing: string[]}>} the generators by name, and `prototypes`:
 *   name -> {make: (lod) => MeshPart[], sway}
 */
export async function loadModules(sources = SOURCES, brought = PROTOTYPES) {
  const modules = {};
  const missing = [];
  await Promise.all(
    Object.entries(sources).map(async ([name, load]) => {
      try {
        const fn = (await load())[name];
        if (typeof fn !== 'function') throw new Error(`it exports no ${name}()`);
        modules[name] = fn;
      } catch (error) {
        modules[name] = WITHOUT[name] ?? nothing;
        missing.push(`${name}: ${error.message}`);
      }
    }),
  );
  modules.prototypes = {};
  for (const { load, sway } of brought) {
    try {
      const { prototypes } = await load();
      for (const [name, make] of Object.entries(prototypes)) modules.prototypes[name] = { make, sway: make.sway ?? sway, painted: make.painted };
    } catch (error) {
      missing.push(`prototypes: ${error.message}`);
    }
  }
  return { modules, missing: missing.sort() };
}
