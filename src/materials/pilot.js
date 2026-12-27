// The three materials of the surface pilot. Unlike the others they are not computed when the page starts: their maps were made
// offline from the project's own Odisha surface kit (tools/build_surface_pilot.mjs, assets/surface-pilot). A file that is missing or
// not the one named here is never shown: the maps of the material that was there before take its place, and that is reported.
//
// MODELLED: the kit is computed, neither photographed nor surveyed.

import { PILOT_KEYS } from '../shared/material_keys.js';

const define = (key, file, bytes, sha256, repeat, size, instead, o = {}) => [key, Object.freeze({
  file, bytes, sha256, repeat: Object.freeze(repeat), size, instead,
  normalScale: 1, detile: 0, dust: 0, grime: 0, metalness: Object.freeze([0, 0]), alphaTest: PILOT_KEYS[key].alphaTest ? 0.45 : 0,
  ...o, macro: Object.freeze({ strength: 0.1, warm: 0.03, ...o.macro }),
})];

/** instead: the material whose maps are shown when the file cannot be used; those of an edge are then left out altogether. */
export const PILOT_MATERIALS = Object.freeze(Object.fromEntries([
  define('pilot_shoulder', 'shoulder.bin', 8388608, '31cefb1ae5ecdef09ed76f7d053e1912f4f765c4b02fecd9fed3dac1a9b84b22', [3, 3], 1024, 'earth', { detile: 1, macro: { strength: 0.14, warm: 0.04 } }),
  define('pilot_edge', 'edge.bin', 2097152, 'b5cc9f08ee1ceebcaf66411b57766dcdf372b308fa307e4d1ce46f5931fbd90f', [3, 2.4], 512, 'earth'),
  define('pilot_stone', 'stone.bin', 2097152, '0369b76b9d92813184905e91d2d15f805549be5301b4b8ce67c97a468450cb6c', [2.4, 2.4], 512, 'stone_khondalite', { dust: 0.1, grime: 0.55, macro: { strength: 0.16, warm: 0.05 } }),
  define('pilot_scene_pot','pilot_scene_pot.bin',2097152,'6d1e38146e36e356fc38b6e23725de4f5b808029c1d0ab314924f37dd6c36e99',[1,1],512,'earth',{macro:{strength:0,warm:0}}),
  define('pilot_scene_broad','pilot_scene_broad.bin',2097152,'6124cbde09336f720df49cb76f77ee8665a15a33e6d590b140455fe0f8ecee0f',[1,1],512,'leaf',{macro:{strength:0,warm:0}}),
  define('pilot_scene_flower','pilot_scene_flower.bin',2097152,'65bb98cdc338ccf83621cbe1a256841d0f1b71f4ae01a4cfa1f147e37d13e4bc',[1,1],512,'leaf',{macro:{strength:0,warm:0}}),
  define('pilot_scene_book_stock','pilot_scene_book_stock.bin',8388608,'5733201dab4a8ee6762bf4ad387e46eb7c6130960e3d0f93cffd1a27153c0559',[1,1],1024,'plastic',{macro:{strength:0,warm:0}}),
  define('pilot_aruna_chlorite_v3','aruna_chlorite_v3.bin',2097152,'17c51ec36cd36508868f4fd29a2b1c28439a5841354f3dcc63caec451abdbe6f',[1,1],512,'stone_chlorite',{normalScale:0.12,macro:{strength:0,warm:0}}),
  define('pilot_bazaar_clay','ananda_clay.bin',2097152,'c88a5649caf7425e46731303efcd314f596caca1a7814833458317e9fca36db9',[.32,.32],512,'plaster',{normalScale:1,macro:{strength:0.03,warm:0.01}}),
  define('pilot_coconut_frond','coconut_frond.bin',8388608,'7c710d03cdd22ed28f565892a2b41cd9aa06ae0e6c26c51c2afc58c7077d2bd4',[1,1],1024,'frond',{normalScale:0,transmit:.45,macro:{strength:0,warm:0}}),
  define('pilot_coconut_solid','coconut_solid.bin',8388608,'bfdcbfe695d25e77da6b9a8f5128ed57e322cc10645d069b7deae4bb9162179c',[1,1],1024,'bark',{normalScale:.65,macro:{strength:0,warm:0}}),
  define('pilot_banyan_v2_bark','pilot_banyan_v2_bark.bin',2097152,'b8737d26db8d101baa2003919387c3133c6bdba9d05ef2b9eb8d6b15dc4139f4',[1,1],512,'bark',{normalScale:.55,macro:{strength:0,warm:0}}),
  define('pilot_banyan_v2_leaf','pilot_banyan_v2_leaf.bin',8388608,'25da44f6e60473fbf1d952810f203352983ddce4526a92d58c7a16b801a748ac',[1,1],1024,'leaf',{normalScale:0,transmit:.6,macro:{strength:0,warm:0}}),
  define('pilot_pump_galvanized','pump_galvanized.bin',2097152,'a1ba99b37e1d3c0c70129538a5aff152ab1272587078623de07402103d895354',[1,1],512,'metal_bare',{normalScale:0.44999998807907104,metalness:[0.7200000286102295,0.7200000286102295],macro:{strength:0,warm:0}}),
  define('pilot_pump_painted','pump_painted.bin',2097152,'a348b5359f630ba3d62a71e95df9b5150ddfe239ee6996e16facc2e68e7624a2',[1,1],512,'metal_bare',{normalScale:0.44999998807907104,metalness:[0.27000001072883606,0.27000001072883606],macro:{strength:0,warm:0}}),
  define('pilot_pump_dark','pump_dark.bin',2097152,'e2ef70d734ae548da3eea54f913fc2f2449b1723883a1a0651d88b947eee3368',[1,1],512,'metal_bare',{normalScale:0.44999998807907104,metalness:[0.2199999988079071,0.2199999988079071],macro:{strength:0,warm:0}}),
]));

const LINEAR = Float64Array.from({ length: 256 }, (_, i) => (i / 255 <= 0.04045 ? i / 255 / 12.92 : ((i / 255 + 0.055) / 1.055) ** 2.4));
const encoded = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

/** The same image with half as many pixels along each side: colours are averaged as light, everything else as numbers. */
function halved(image, size, srgb) {
  const half = size / 2;
  const out = new Uint8Array(half * half * 4);
  for (let y = 0; y < half; y++) for (let x = 0; x < half; x++) for (let k = 0; k < 4; k++) {
    const at = (dx, dy) => image[((2 * y + dy) * size + 2 * x + dx) * 4 + k];
    const four = [at(0, 0), at(1, 0), at(0, 1), at(1, 1)];
    out[(y * half + x) * 4 + k] = srgb && k < 3
      ? Math.round(255 * encoded(four.reduce((sum, v) => sum + LINEAR[v], 0) / 4))
      : Math.round(four.reduce((sum, v) => sum + v, 0) / 4);
  }
  return out;
}

/** Colour and relief as makeMaps() gives them, from the bytes of a file. */
export function unpackPilot(key, bytes, size) {
  let pixels = PILOT_MATERIALS[key].size;
  let [color, relief] = [bytes.slice(0, pixels * pixels * 4), bytes.slice(pixels * pixels * 4)];
  for (; pixels > size; pixels /= 2) [color, relief] = [halved(color, pixels, true), halved(relief, pixels, false)];
  if (pixels !== size) throw new Error(`${key} cannot be shown with ${size} pixels`);
  return { color, relief };
}

/**
 * The two images of a pilot material.
 * @param {string} key of PILOT_MATERIALS @param {number} size pixels per side
 * @param {(path: string) => Promise<ArrayBuffer>} read a file of assets/surface-pilot
 * @param {(key: string, size: number) => {color: Uint8Array, relief: Uint8Array}} makeMaps
 * @returns {Promise<{color: Uint8Array, relief: Uint8Array, problems: string[]}>}
 */
export async function pilotMaps(key, size, read, makeMaps) {
  const { file, bytes: length, sha256, instead } = PILOT_MATERIALS[key];
  try {
    const bytes = new Uint8Array(await read(file));
    if (bytes.length !== length) throw new Error(`${bytes.length} bytes instead of ${length}`);
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    if ([...digest].map((b) => b.toString(16).padStart(2, '0')).join('') !== sha256) throw new Error('it is not the file it should be');
    return { ...unpackPilot(key, bytes, size), problems: [] };
  } catch (error) {
    const maps = makeMaps(instead, size);
    if (PILOT_KEYS[key].alphaTest) for (let i = 3; i < maps.color.length; i += 4) maps.color[i] = 0;
    return { ...maps, problems: [`Surface pilot, ${file}: ${error.message}. The old surface is shown.`] };
  }
}
