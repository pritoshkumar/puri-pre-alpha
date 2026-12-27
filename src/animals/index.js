// The animals of the streets of Puri: cattle, dogs, birds. Everything another module needs is exported here.
//
//   buildAnimal(name, { lod }), TRIANGLES, paletteOf(name, look)   figures, in the format of src/people/skinned_mesh.js
//   new AnimalClips()   the table of their poses: prepare() or adopt(data), rowAt(clip, phase)
//   new Herd({ ... })   the animals around the player, see herd.js

export { AnimalClips, CHARACTERS, TRIANGLES, buildAnimal, describe, paletteOf } from './cast.js';
export { rowAt } from './clips.js';
export { Herd } from './herd.js';
