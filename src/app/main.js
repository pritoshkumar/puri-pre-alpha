// The page: loads the town, then does the same things for every frame: input, simulation, streaming, drawing, a few words.
// Everything comes from the folder this page lies in. Nothing here talks to another computer.

import * as animals from '../animals/index.js';
import { CHARACTERS, paletteOf } from '../people/cast.js';
import { Atmosphere } from '../render/atmosphere.js';
import { openContext } from '../render/gl.js';
import { dazzleOf } from '../render/light_maps.js';
import { lookDirection } from '../render/math.js';
import { GpuTimer } from '../render/gpu_timer.js';
import { OwnBody } from '../render/own_body.js';
import { People } from '../render/people.js';
import { Riders } from '../render/riders.js';
import { QUALITY, Renderer } from '../render/renderer.js';
import { Scene } from '../render/scene.js';
import { START_TIME, sunPosition } from '../render/sun.js';
import { MaterialTextures, PILOT_SLOTS, SLOTS } from '../render/textures.js';
import { TownMap } from '../render/town_map.js';
import { Vehicles } from '../render/vehicles.js';
import { WORLD } from '../shared/world_config.js';
import { withoutModelledPumps } from '../shared/modelled_pumps.js';
import { pilotOf } from '../shared/pilot.js';
import { checkedCoconutMaps } from './coconut_canary_gate.js';
import {checkedBanyanMaps} from './banyan_canary_gate.js';
import {checkedPumpMaps,createSceneTrialMaterials} from './pump_canary_gate.js';
import { crowdWith } from '../sim/crowd.js';
import { herdWith } from '../sim/herd.js';
import { Simulation } from '../sim/simulation.js';
import { Stream } from '../stream/stream.js';
import { SPECS, VEHICLE_TYPES, pilotRigs, poseRig, rigs } from '../traffic/index.js';
import { WorldData, httpReader } from '../world/world_data.js';
import { creditLine, fillAbout } from './about.js';
import { Hud, show, write } from './hud.js';
import { Input, KEYS } from './input.js';
import { MapView } from './map_view.js';
import { mappedWallLines } from './map_linear_sources.js';
import { MiniMap, sizeFor } from './minimap.js';
import { FrameLog } from './perf.js';
import { START, placesOf } from './places.js';
import { DIRECT_IDS, directDestination, prepareDirectArrival, commitDirectArrival } from './direct_destination.js';
import { lookAt } from './what_is.js';
import { Store, validSettings } from './settings.js';
import { distanceText, obstacleText, offerText, reasonText, ridesText, walkingTime, wayNote } from './words.js';

const CLOUDS = 0.35;
const NEAR = 130; // metres around the player that must be complete before the walk begins
const TEXTURES = { high: { big: 1024, small: 512 }, medium: { big: 1024, small: 512 }, low: { big: 512, small: 256 } };
const MOST_PIXELS = 2560 * 1440; // larger windows are drawn at this size and scaled up
const LONGEST_FRAME = 0.1; // seconds; after a hitch the world does not jump ahead
const WORDS_EVERY = 0.12; // seconds between updates of the texts
const SAVE_EVERY = 5;

const el = (id) => document.getElementById(id);
const SCREENS = ['start', 'menu', 'map', 'settings', 'about', 'trouble', 'nata-study', 'jagamohana-study'];

const store = new Store((() => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
})());
const settings = validSettings(store.read('settings'));
const hud = new Hud(el);
const log = new FrameLog();
const input = new Input({ canvas: el('view'), window, document, onCommand: command, onJumps: () => hud.say('The mouse jumps. In the settings you can look around with a button held instead') });

/** Whose wishes the feet follow: the player's,. @type {{read: typeof input.read}} */
let hand = input;
/** Filled by boot(). @type {any} */
let app = null;
/** Silent PRE-ALPHA. */
let sound = null;
/** What the loop does. @type {'nothing' | 'loading' | 'walking'} */
let doing = 'nothing';
/** @type {{x: number, z: number, most: number, done: () => void, fail: (error: Error) => void} | null} */
let loading = null;
let screen = 'start';
/** What the eyes are used to: share of open sky, and how dazzled they are. */
const used = { open: 1, dazzle: 0 };
/** Vehicle whose driver is thinking about the way. @type {string | null} */
let waitingFor = null;
let selectedDirect = null;
let travelBusy = false;
let nataRoom = null;
let nataOpening = false;
let jagaRoom = null;
let jagaOpening = false;
let jagaPending = null;
let [last, sinceWords, sinceSave] = [0, 0, 0];
/** Frames until a window that is being pulled to another size counts as finished: every new size costs new buffers. */
let unsettled = 0;

// --- screens ----------------------------------------------------------------------------------------------------------------

function showScreen(name) {
  if (jagaPending && name !== 'menu') jagaPending.abort();
  if(screen==='map' && name!=='map')app?.map?.close();
  screen = name;
  for (const s of SCREENS) show(el(s), s === name);
  show(el('hud'), name === null);
  if (name !== null) el(name).querySelector('button:enabled')?.focus();
}

function trouble(error) {
  console.error(error);
  if (screen === 'trouble') return; // what comes after the first failure is mostly its consequence
  if (nataRoom) closeNata(); // release only the separate study before showing a genuine city error
  if (jagaRoom) closeJagamohana();
  if (doing === 'walking') save();
  doing = 'nothing';
  input.stop();
  sound?.scape.pause();
  write(el('trouble-text'), String(error?.message ?? error));
  showScreen('trouble');
}

function pause(name = 'menu') {
  if (doing === 'walking') {
    doing = 'nothing';
    // A grounded pedestrian stops at the map marker, rather than carrying pre-map walking inertia into resume.
    // Do not change vehicle, airborne, climbing, mover or ordinary menu physics.
    if (name === 'map' && app.sim.state === 'foot') app.sim.walker.stopForMap();
    save();
    log.pause();
  }
  input.stop({ map: name === 'map' });
  sound?.scape.pause();
  write(el('menu-note'), '');
  if (name === 'map') openMap();
  else showScreen(name);
}

/** @param {Event} [event] the press that led here: it lets the sound begin */
async function walkOn(event) {
  if (!document.hidden) sound?.scape.gesture(event);
  showScreen(null);
  doing = 'walking';
  last = performance.now();
  if (!(await input.start())) hud.say('Click into the picture to look around');
}

function command(name) {
  if (name === 'use') use();
  else if (name === 'map') pause('map');
  else if (name === 'menu') pause('menu');
  else if (name === 'minimap') toggleMini();
  else if (name === 'help') hud.help(app.sim.state);
  else if (name === 'perf') show(el('perf'), el('perf').hidden);
  else if (name === 'what') {
    const { yaw, pitch } = app.sim.view;
    lookAt(app, app.eye, lookDirection(yaw, pitch)).then((answer) => hud.answer(answer), trouble);
  }
}

/** The small map on or off, by its key. Only that: neither sound nor picture is set anew, and the saved walk is not touched. */
function toggleMini() {
  settings.minimap = el('set-minimap').checked = !settings.minimap;
  store.write('settings', settings);
  showMini();
}

/** As large as the window has room for, and away where it has none or the player does not want it. */
function showMini() {
  const size = settings.minimap ? sizeFor(window.innerWidth, window.innerHeight) : 0;
  show(el('minimap'), size > 0);
  app.mini.resize(size, window.devicePixelRatio || 1);
}

// --- the map ----------------------------------------------------------------------------------------------------------------

const onFoot = (metres) => `${distanceText(metres)} on foot, about ${walkingTime(metres, WORLD.player.walkSpeed)}`;

function openMap(note = 'Click on the map or choose a place. The way to it is shown while you walk or ride.') {
  const { sim, map, places } = app;
  selectedDirect = null;
  el('map-direct').disabled = true;
  showScreen('map');
  write(el('map-note'), note);
  const here = sim.position;
  el('map-places').replaceChildren(...places.map((p) => {
    const row = document.createElement('div');
    row.className = 'map-place-row';
    const button = document.createElement('button');
    const far = document.createElement('small');
    const way = sim.guide.way(here, p);
    far.textContent = way.ok ? distanceText(way.route.length) : '';
    button.append(p.name, far);
    button.addEventListener('click', () => {
      choose(p);
      map.moment=moment();
      map.fitRoute();
    });
    row.append(button);
    if (app.direct.has(p.id)) {
      const direct = document.createElement('button');
      direct.type = 'button';
      direct.className = 'direct-place';
      direct.textContent = 'Go straight';
      direct.setAttribute('aria-label', `Go straight to ${p.name}`);
      direct.addEventListener('click', (event) => travelTo(p.id, event).catch(trouble));
      row.append(direct);
    }
    return row;
  }));
  showWay();
  map.open(moment());
  el('map-canvas').focus();
}

const moment = () => ({ player: { ...app.sim.position, yaw: app.sim.view.yaw }, route: app.sim.guide.route, target: app.sim.guide.target });

function showWay() {
  const { guide } = app.sim;
  el('map-clear').disabled = guide.target === null;
  el('map-fit-route').disabled = !guide.route;
  if (!guide.target) return;
  const name = guide.target.name ?? 'Chosen place';
  write(el('map-note'), guide.route ? `${name}: ${onFoot(guide.remaining)}. ${wayNote(guide, app.sim.state)}` : `${name}: ${guide.problem}`);
}

function choose(place) {
  const { sim, map } = app;
  selectedDirect = place.id && app.direct.has(place.id) ? place.id : null;
  el('map-direct').disabled = selectedDirect === null;
  sim.guide.set(sim.position, place);
  showWay();
  map.moment = moment();
  if(map.routeFitted) map.fitRoute();
  else map.draw();
}

/** Load a mapped exterior, prepare on a separate native walker, then commit an exact arrival. */
async function travelTo(id, event) {
  if (travelBusy || !['start', 'menu', 'map'].includes(screen)) return;
  const target = app.direct.get(id);
  if (!target) return;
  if (app.sim.state !== 'foot') {
    write(el(screen === 'map' ? 'map-note' : screen === 'menu' ? 'menu-note' : 'start-note'),
      'Finish the ride before using Go straight. Your position is unchanged.');
    return;
  }
  travelBusy = true;
  const before = screen;
  const note = `No safe direct arrival is available near ${target.name}. Your position is unchanged.`;
  const panel = el(before);
  const focus = document.activeElement;
  const wasInert = panel.inert;
  const wasBusy = panel.getAttribute('aria-busy');
  const status = el(before === 'map' ? 'map-note' : before === 'menu' ? 'menu-note' : 'start-note');
  panel.inert = true;
  panel.setAttribute('aria-busy', 'true');
  write(before === 'start' ? el('stage') : status, `Opening streets near ${target.name}`);
  let committed = false;
  try {
    await loadAround(target.x, target.z);
    const ready = prepareDirectArrival(target, app.sim);
    if (!ready.ok || !commitDirectArrival(app.sim, ready)) {
      write(status, ready.reason === 'not-on-foot' ? 'Finish the ride before using Go straight. Your position is unchanged.' : note);
      return;
    }
    committed = true;
    save();
    app.sim.settle();
    app.sim.notices.length = 0;
    getUsedTo(1);
    draw(0);
    words(0); // Hide the former route HUD before the next walking frame.
    app.renderer.warm();
  } catch (error) {
    if (committed) throw error; // the saved arrival is real; normal trouble handling says so
    write(status, note);
    return;
  } finally {
    panel.inert = wasInert;
    if (wasBusy === null) panel.removeAttribute('aria-busy');
    else panel.setAttribute('aria-busy', wasBusy);
    if (!committed && screen === before && focus?.isConnected) focus.focus();
    travelBusy = false;
  }
  await walkOn(event);
}

// --- getting in and out -----------------------------------------------------------------------------------------------------

function use() {
  const { sim, stream } = app;
  const offer = sim.offer();
  if (!offer) {
    // Nothing within reach: say why, or where to go. On getting on or off a second press means nothing.
    if (sim.state !== 'foot') return;
    if (sim.whereabouts().onFootOnly) hud.say(reasonText('walk-only-zone'));
    else hud.say(ridesText(sim.rides(), { ...sim.position, yaw: sim.view.yaw }) || 'No vehicle to get into near here. Rickshaws wait along the larger streets');
    return;
  }
  if (!offer.ok) {
    hud.say(offerText(offer, null).note);
    return;
  }
  const got = sim.use(offer);
  if (got.ok) return;
  if (got.reason === 'no-destination') {
    pause('map');
    write(el('map-note'), 'Where do you want to go? Choose a place, walk on and get in.');
  } else if (got.reason === 'plan-first') {
    if (waitingFor === offer.id) return;
    waitingFor = offer.id;
    // Thinking about the way takes a while: that happens beside the picture, not in it.
    stream.request(`?${JSON.stringify(got.request)}`, -900, ({ plan }) => {
      sim.desk.prepare(got.request, plan);
      waitingFor = null;
      const now = sim.offer();
      if (now?.id !== offer.id || !now.ok) return; // gone away meanwhile
      const second = sim.use(now);
      if (!second.ok) hud.say(reasonText(second.reason));
    });
  } else hud.say(reasonText(got.reason));
}

// --- being somewhere --------------------------------------------------------------------------------------------------------

function save() {
  store.write('state', app.sim.save());
}

/** Build the native world around a place before asking it to accept a walker. */
async function loadAround(x, z) {
  await new Promise((done, fail) => {
    loading = { x, z, most: 0, done, fail };
    doing = 'loading';
  });
}

/** Build everything around a place and put the player there. @param {object} state for Simulation.restore */
async function goTo(state) {
  const { sim } = app;
  await loadAround(state.walker.x, state.walker.z);
  const placed = sim.restore(state);
  if (placed.ok) {
    sim.settle();
    sim.notices.length = 0;
    getUsedTo(1);
    draw(0);
    app.renderer.warm();
  }
  return placed;
}

const atStart = () => ({ walker: { x: START.x, z: START.z, yaw: START.yaw } });

async function restart() {
  const { sim } = app;
  sim.mobility.reset();
  sim.guide.clear();
  el('go-on').disabled = el('go-new').disabled = true;
  showScreen('start');
  const placed = await goTo(atStart());
  if (!placed.ok) throw new Error(`The start is not free: ${placed.reason}`);
  store.forget('state');
}

// --- the loop ---------------------------------------------------------------------------------------------------------------

function keepLoading() {
  const { renderer, vehicles, stream, materials } = app;
  const shaders = renderer.prepare();
  const models = shaders === 1 ? vehicles.prepare() : 0;
  stream.update(loading.x, loading.z, 1, 10); // a whole second: nothing has to fade in while nobody looks
  const never = stream.blocked(NEAR);
  if (never) throw new Error(`The town cannot be opened. ${never}`);
  const left = stream.outstanding(NEAR).length;
  loading.most = Math.max(loading.most, left);
  if (materials && ![...stream.extras.keys()].some((id) => id[0] === '=')) {
    try{materials.finish()}catch(error){
      if(!materials.banyanEnabled&&!materials.pumpEnabled)throw error;
      doing='nothing';const url=new URL(location.href);url.searchParams.delete('banyan');url.searchParams.delete('pump');location.replace(url);return;
    }
    app.materials = null;
  }
  const built = loading.most ? 1 - left / loading.most : 0;
  el('progress').value = 0.1 * shaders + 0.1 * models + 0.8 * built;
  write(el('stage'), shaders < 1 ? 'Preparing the graphics card' : left ? `Building streets and houses: ${left} parts to go` : 'Building vehicles');
  if (shaders < 1 || models < 1 || app.materials || !stream.settled(NEAR)) return;
  const { done } = loading;
  loading = null;
  doing = 'nothing';
  write(el('stage'), 'Ready');
  done();
}

/** @param {number} share of the way to what the light around is like now */
function getUsedTo(share) {
  const { sim, map2d, renderer } = app;
  const { eye, yaw, pitch } = sim.view;
  const open = map2d.openAt(eye[0], eye[2], eye[1]);
  const sand = sim.state === 'foot' && (sim.walker.ground.kind === 'beach' || sim.walker.ground.kind === 'water');
  used.open += (open - used.open) * share;
  used.dazzle += (dazzleOf(lookDirection(yaw, pitch), renderer.daylight.sunDir, open, sand) - used.dazzle) * share;
}

/** One picture of what there is, from where the player stands. @param {number} [number] of the frame, for the log */
function draw(dt, number) {
  const { sim, renderer, scene, map2d, vehicles, people, riders, body, timer } = app;
  const view = { ...sim.view, fovY: (settings.fov * Math.PI) / 180, aspect: renderer.width / renderer.height };
  view.eye = body.follow(vehicles.under(sim.traffic, sim.mobility, dt), view.eye, { look: sim.head, bob: settings.bob }, dt);
  app.eye = view.eye;
  people.begin(view);
  people.crowd(sim.crowd);
  if (sim.herd) people.crowd(sim.herd, 1);
  riders.begin();
  vehicles.update(sim.traffic, sim.mobility, view, dt, { people, riders });
  body.draw(people);
  people.end();
  timer.begin(number);
  renderer.render(view, scene, map2d, { time: sim.time, ...used, clouds: CLOUDS, under: vehicles.undersides });
  timer.end();
}

function walk(now) {
  const { sim, stream, renderer, map2d } = app;
  const dt = Math.min(LONGEST_FRAME, (now - last) / 1000);
  last = now;
  const number = log.frame(now);
  const began = performance.now();

  sim.update(dt, hand.read(dt, { driving: sim.state === 'driving' }));
  hear(dt);
  hud.tell(sim.notices.splice(0));
  const { x, z } = sim.position;
  stream.update(x, z, dt);
  if (stream.pool.dead) throw new Error(`No further streets can be built: ${stream.pool.dead}. Your place is saved.`);
  getUsedTo(1 - Math.exp(-dt / 1.2)); // eyes take a moment
  draw(dt, number);

  sinceWords += dt;
  if (sinceWords > WORDS_EVERY) {
    words(sinceWords);
    sinceWords = 0;
  }
  sinceSave += dt;
  if (sinceSave > SAVE_EVERY) {
    sinceSave = 0;
    save();
  }
  const { calls, triangles } = renderer.stats;
  log.done({ cpu: performance.now() - began, calls, triangles, note: stream.taken.join(' ') });
}

/** A fault in the sound ends the sound, not the walk. */
function hear(dt) {
  try {
    sound?.scape.update(dt);
  } catch (error) {
    console.error(error);
    app.world.notes.push(`The sound has ended: ${error.message}`);
    endSound();
  }
}

function endSound() {
  sound?.controls.destroy();
  sound?.scape.dispose();
  sound = null;
}

function words(dt) {
  const { sim, stream, renderer, scene } = app;
  const onFootNow = sim.state === 'foot';
  if (onFootNow) for (const { tag } of sim.walker.contacts) hud.say(obstacleText(tag, stream.blocked(5) !== null));
  const offer = sim.offer();
  hud.update(dt, {
    place: sim.whereabouts(), offer, guide: sim.guide, yaw: sim.view.yaw,
    speed: onFootNow ? null : Math.abs(sim.riding.speed ?? 0), waiting: waitingFor !== null && offer?.id === waitingFor,
    state: sim.state, rides: onFootNow && !offer?.ok ? sim.rides() : [], at: sim.position,
  });
  app.mini.update({ ...sim.position, yaw: sim.view.yaw });
  if (el('perf').hidden) return;
  const s = log.summary(300);
  const { calls, triangles } = renderer.stats;
  if (s) {
    write(el('perf'), [
      `${s.fps.toFixed(0)} pictures per second, slowest 1 %: ${s.low1.toFixed(0)}`,
      `worst ${s.worst.toFixed(0)} ms, own work ${s.cpu.toFixed(1)} ms`,
      s.gpu === null ? 'time of the graphics card unknown' : `graphics card ${s.gpu.toFixed(1)} ms: ${Object.entries(s.gpuParts).map(([part, ms]) => `${part} ${ms.toFixed(1)}`).join(', ')}`,
      renderer.caps.card || 'graphics card unknown',
      `${renderer.width} x ${renderer.height}, ${calls} calls, ${(triangles / 1e6).toFixed(2)} M triangles`,
      `${(scene.bytes / 1e6).toFixed(0)} MB of geometry, ${stream.planner.wanted.size} parts to come, ${stream.problems.size} problems`,
      `at ${sim.position.x.toFixed(1)}, ${sim.position.z.toFixed(1)}`,
    ].join('\n'));
  }
}

function frame(now) {
  requestAnimationFrame(frame);
  try {
    if (unsettled > 0 && --unsettled === 0) resize();
    if (doing === 'loading') keepLoading();
    else if (doing === 'walking') walk(now);
  } catch (error) {
    if (loading?.fail) {
      const { fail } = loading;
      loading = null;
      doing = 'nothing';
      fail(error);
    } else trouble(error);
  }
}

// --- beginning --------------------------------------------------------------------------------------------------------------

/** Size of the picture in pixels of the screen, where the browser says it: with a scale such as 125 % it cannot be worked out for sure. */
let exact = null;

function resize() {
  const scale = window.devicePixelRatio || 1;
  const [w, h] = exact ?? [window.innerWidth * scale, window.innerHeight * scale];
  const share = Math.min(1, Math.sqrt(MOST_PIXELS / (w * h)));
  const [width, height] = [w, h].map((v) => Math.max(2, Math.round(v * share)));
  Object.assign(el('view'), { width, height });
  app.renderer.resize(width, height);
  showMini();
  if (screen === 'map') app.map.resize();
  if (doing === 'nothing' && app.eye && screen !== 'trouble') draw(0); // a new size empties the picture behind the menu
}

function watchSize() {
  window.addEventListener('resize', () => { unsettled = 10; });
  if (!window.ResizeObserver) return;
  const observer = new ResizeObserver(([{ devicePixelContentBoxSize: [size] = [] }]) => {
    if (!size) return;
    exact = [size.inlineSize, size.blockSize];
    unsettled = 10;
  });
  try {
    observer.observe(el('view'), { box: 'device-pixel-content-box' });
  } catch {
    // This browser does not measure in pixels of the screen.
  }
}

function applySettings() {
  const { sim, renderer } = app;
  input.mouse = settings.mouse;
  input.sensitivity = settings.sensitivity;
  input.invert = settings.invert;
  sim.walker.bob = settings.bob;
  sim.setDensity(settings);
  if (renderer.quality !== QUALITY[settings.quality]) renderer.setQuality(QUALITY[settings.quality]);
  showMini();
  el('set-later').hidden = app.textures === TEXTURES[settings.quality].big;
  store.write('settings', settings);
}

// Illustrative optical presets only; no calendar, rain, temperature or saved-state change.
function illustrativeDaylight(mode, sunDir) {
  if (mode === 'Stock') return new Atmosphere().daylight(sunDir);
  const haze = mode === 'Clear' ? 0.12 : mode === 'Haze' ? 0.78 : NaN;
  if (!Number.isFinite(haze)) throw new RangeError('Unknown optical preset');
  const height = mode === 'Clear' ? 1320 : 390;
  const stock = new Atmosphere();
  const rayleigh = stock.groundExtinction[1] - stock.mieExtinction[1];
  const extinction = 0.000042 + 0.00072 * haze * haze;
  return new Atmosphere({ aerosolHeight: height, aerosolDepth: (extinction - rayleigh) * height }).daylight(sunDir);
}

// The outdoor pause path has already stopped input, saved the real place and halted walking.
// Study movement lives in an independent room; no city sim, stream or storage is called here.
function closeNata() {
  const room = nataRoom;
  nataRoom = null;
  try {
    room?.dispose();
  } finally {
    if (screen === 'nata-study') {
      showScreen('menu');
      el('to-nata').focus();
    }
  }
}

async function exploreNata() {
  if (nataRoom || nataOpening || screen !== 'menu' || doing !== 'nothing' || travelBusy || input.active) return;
  if (app.sim.state !== 'foot') {
    write(el('menu-note'), 'Get out of your vehicle before exploring the historical hall study.');
    return;
  }
  nataOpening = true;
  el('to-nata').disabled = true;
  try {
    const { openNataRoom } = await import('../interior/nata_view.js');
    if (screen !== 'menu' || doing !== 'nothing' || travelBusy || input.active || app.sim.state !== 'foot') return;
    nataRoom = openNataRoom(el('nata-study'), () => closeNata(), (error) => {
      closeNata();
      write(el('menu-note'), 'Interior study closed: ' + String(error?.message ?? error));
    });
    showScreen('nata-study');
    nataRoom.focus();
  } catch(error) {
    closeNata();
    if (screen === 'menu') write(el('menu-note'), 'Interior study unavailable: ' + String(error?.message ?? error));
  } finally {
    nataOpening = false;
    el('to-nata').disabled = false;
  }
}

// Separate historical Jagamohana room. The real outdoor pause/save path is already complete.
// Never resume, relocate, save or otherwise write the city state from this room.
function closeJagamohana() {
  const room = jagaRoom;
  jagaRoom = null;
  try {
    room?.dispose();
  } finally {
    if (screen === 'jagamohana-study') {
      showScreen('menu');
      el('to-jagamohana').focus();
    }
  }
}

async function exploreJagamohana() {
  if (jagaRoom || jagaOpening || nataRoom || nataOpening || screen !== 'menu' || doing !== 'nothing' || travelBusy || input.active) return;
  if (app.sim.state !== 'foot') {
    write(el('menu-note'), 'Get out of your vehicle before exploring the historical hall study.');
    return;
  }
  const pending = new AbortController();
  jagaPending = pending;
  jagaOpening = true;
  el('to-jagamohana').disabled = true;
  el('to-nata').disabled = true;
  write(el('menu-note'), 'Preparing the exact historical Jagamohana study...');
  let prepared = null;
  try {
    const { prepareJagamohana } = await import('../interior/jagamohana_view.js');
    if (pending.signal.aborted) return;
    prepared = await prepareJagamohana(pending.signal);
    if (pending.signal.aborted || screen !== 'menu' || doing !== 'nothing' || travelBusy || input.active || nataOpening || nataRoom || app.sim.state !== 'foot') return;
    jagaRoom = prepared.open(el('jagamohana-study'), () => closeJagamohana(), (error) => {
      closeJagamohana();
      write(el('menu-note'), 'Historical room closed: ' + String(error?.message ?? error));
    });
    jagaPending = null;
    write(el('menu-note'), '');
    showScreen('jagamohana-study');
    jagaRoom.focus();
  } catch(error) {
    closeJagamohana();
    if (!pending.signal.aborted && screen === 'menu') write(el('menu-note'), 'Historical room unavailable: ' + String(error?.message ?? error));
  } finally {
    prepared?.dispose();
    if (jagaPending === pending) jagaPending = null;
    jagaOpening = false;
    el('to-jagamohana').disabled = false;
    el('to-nata').disabled = nataOpening;
  }
}

function wireButtons() {
  const on = (id, act) => el(id).addEventListener('click', (event) => Promise.resolve(act(event)).catch(trouble));
  // Session-only normal Pause-menu control; the existing startup light is unchanged.
  const weatherModes = ['Stock', 'Clear', 'Haze'];
  let weatherMode = 0;
  const weatherButton = Object.assign(document.createElement('button'), { id: 'illustrative-weather', type: 'button', textContent: 'Weather (illustrative): Stock' });
  el('to-settings').before(weatherButton);
  on('illustrative-weather', () => {
    const next = (weatherMode + 1) % weatherModes.length;
    app.renderer.setDaylight(illustrativeDaylight(weatherModes[next], sunPosition(START_TIME).dir));
    weatherMode = next;
    weatherButton.textContent = 'Weather (illustrative): ' + weatherModes[weatherMode];
  });
  on('go-on', walkOn);
  on('go-new', async (event) => {
    // Already there unless a saved place was loaded.
    if (Math.hypot(app.sim.position.x - START.x, app.sim.position.z - START.z) > 5) await restart();
    await walkOn(event);
  });
  on('go-direct', (event) => travelTo(el('start-destination').value, event));
  on('menu-direct', (event) => travelTo(el('menu-destination').value, event));
  on('map-direct', (event) => travelTo(selectedDirect, event));
  on('resume', walkOn);
  on('to-nata', exploreNata);
  on('to-jagamohana', exploreJagamohana);
  on('to-map', () => openMap());
  on('to-settings', () => {
    sound?.controls.refresh();
    showScreen('settings');
  });
  on('to-about', () => {
    fillAbout(el('about-text'), { index: app.world.index, notes: app.world.notes, problems: app.stream.problems, recordings: sound?.recordings });
    showScreen('about');
  });
  on('unstick', () => {
    const { ok, moved, dist, reason } = app.sim.recover();
    write(el('menu-note'), !ok ? `That did not work: ${reasonText(reason)}` : moved ? `You now stand ${dist.toFixed(1)} m away` : 'You stand well, nothing was changed');
  });
  on('restart', async (event) => {
    await restart();
    await walkOn(event);
  });
  on('map-open', () => { if(doing==='walking') pause('map'); });
  on('map-fit', () => { app.map.fitCity(); el('map-canvas').focus(); });
  on('map-center', () => { app.map.centerPlayer(); el('map-canvas').focus(); });
  on('map-fit-route', () => { app.map.fitRoute(); el('map-canvas').focus(); });
  on('map-minus', () => { app.map.zoom(1/1.4); el('map-canvas').focus(); });
  on('map-plus', () => { app.map.zoom(1.4); el('map-canvas').focus(); });
  on('map-details', () => {const enabled=app.map.toggleDetails();el('map-details').setAttribute('aria-pressed',String(enabled));el('map-detail-info').hidden=!enabled;el('map-canvas').focus();});
  on('map-close', walkOn);
  on('map-clear', () => {
    app.sim.guide.clear();
    selectedDirect = null;
    el('map-direct').disabled = true;
    openMap();
  });
  on('reload', () => location.reload());
  for (const back of document.querySelectorAll('.back')) back.addEventListener('click', () => {
    sound?.scape.pause(); // the settings let one listen while choosing
    showScreen('menu');
  });

  for (const key of ['quality', 'fov', 'mouse', 'sensitivity', 'invert', 'bob', 'minimap', 'traffic', 'people']) {
    const field = el(`set-${key}`);
    const box = field.type === 'checkbox';
    if (box) field.checked = settings[key];
    else field.value = String(settings[key]);
    field.addEventListener('input', () => {
      const value = box ? field.checked : field.type === 'range' ? Number(field.value) : field.value;
      Object.assign(settings, validSettings({ ...settings, [key]: value }));
      applySettings();
      syncMouse();
    });
  }
  const radios = [...document.querySelectorAll('[name="start-mouse"]')];
  const syncMouse = () => {
    for (const r of radios) r.checked = r.value === settings.mouse;
    el('set-mouse').value = settings.mouse;
  };
  for (const r of radios) r.addEventListener('change', () => {
    settings.mouse = r.value;
    applySettings();
    syncMouse();
  });
  syncMouse();

  window.addEventListener('keydown', (e) => {
    // The keys of the walk are off while a screen is open; these two lead back. A key that has just opened a screen is not
    // meant for closing it as well.
    if (e.defaultPrevented || e.repeat || e.ctrlKey || e.altKey || e.metaKey || input.active || doing === 'loading' || screen === 'start' || screen === 'trouble' || screen === 'nata-study' || screen === 'jagamohana-study') return;
    if (e.code === 'Escape' || (e.code === 'KeyM' && screen === 'map')) {
      e.preventDefault();
      if (screen === 'menu' || screen === 'map') walkOn(e);
      else {
        sound?.scape.pause();
        showScreen('menu');
      }
    }
  });
  // Where the press that began the walk did not open the sound, the next one does.
  for (const type of ['pointerdown', 'keydown']) window.addEventListener(type, (e) => { if (doing === 'walking') sound?.scape.gesture(e); }, true);
}

async function boot() {
  el('keys').replaceChildren(...KEYS.map(([key, what]) => {
    const row = document.createElement('tr');
    row.append(...[key, what].map((text) => Object.assign(document.createElement('td'), { textContent: text })));
    return row;
  }));

  const canvas = el('view');
  const gl = openContext(canvas);
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
      // Existing driver-loss handling preserves state and stops gameplay. Restart the same scene with the stock banyan.
      const url=new URL(location.href);if(url.searchParams.get('banyan')==='trial'||url.searchParams.get('pump')==='trial'){url.searchParams.delete('banyan');url.searchParams.delete('pump');history.replaceState(history.state,'',url);}
    trouble(new Error('The graphics driver was restarted. Your place is saved.'));
  });
  const renderer = new Renderer(gl, QUALITY[settings.quality]);
  const scene = new Scene(gl);
  const map2d = new TownMap(gl);
  const pilot = pilotOf(location.search);
  const wantsCoconut=pilot.surface&&new URLSearchParams(location.search).get('coconut')==='trial'&&TEXTURES[settings.quality].big===1024;
  const coconutMaps=wantsCoconut?await checkedCoconutMaps(httpReader(new URL('assets/surface-pilot/',document.baseURI)),1024):null;
  const wantsBanyan=pilot.surface&&new URLSearchParams(location.search).get('banyan')==='trial';
  const banyanMaps=wantsBanyan?await checkedBanyanMaps(httpReader(new URL('assets/surface-pilot/',document.baseURI)),TEXTURES[settings.quality].big,TEXTURES[settings.quality].small):null;
  const noPumps=withoutModelledPumps(location.search);
  const wantsPump=!noPumps&&pilot.surface&&new URLSearchParams(location.search).get('pump')==='trial';
  const pumpMaps=wantsPump?await checkedPumpMaps(httpReader(new URL('assets/surface-pilot/',document.baseURI)),TEXTURES[settings.quality].small):null;
  const {materials,coconutReady,banyanReady,pumpReady}=createSceneTrialMaterials(gl,(c,b,p)=>new MaterialTextures(gl,TEXTURES[settings.quality],pilot.surface,c,b,p),coconutMaps,banyanMaps,pumpMaps);

  renderer.setMaterials(materials);
  renderer.setDaylight(new Atmosphere().daylight(sunPosition(START_TIME).dir));

  const world = await WorldData.open(httpReader(new URL('data/world/', document.baseURI)));
  write(el('credit'), creditLine(world.index.credits));
  const [roads, graph, zones, landmarks, { areas }, coast, coverage, walls] = await Promise.all(['roads', 'graph', 'zones', 'landmarks', 'areas', 'coast', 'coverage', 'walls'].map((n) => world.once(`${n}.json`)));
  world.index.coverage = coverage;
  const sim = new Simulation({ roads, graph, zones, landmarks, walls }, world.terrain, { seed: 'puri', density: settings.traffic, crowd: crowdWith({ seed: 'puri', density: settings.people }) });
  sim.planElsewhere = true;

  // Two processors stay free: one for this loop, one for the browser and the graphics driver.
  const plain = new URL('../stream/worker.js', import.meta.url);
  plain.search = 'pilot=off'; // helpers at this address lay the ground without the surface pilot
  const detailed = new URL('../stream/worker.js', import.meta.url);
  if(coconutReady)detailed.searchParams.set('coconut','trial-ready');
  if(banyanReady)detailed.searchParams.set('banyan','trial-ready');
  if(pumpReady)detailed.searchParams.set('pump','trial-ready');
  if(noPumps)for(const address of [plain,detailed])address.searchParams.set('modelled-pumps','off');
  const helper = () => new Worker(pilot.surface ? detailed : plain,{type:'module'});
  const workers = Array.from({ length: Math.min(6, Math.max(1, (navigator.hardwareConcurrency || 4) - 2)) }, helper);
  if(banyanReady||pumpReady){
    const checks=await Promise.all(workers.map(w=>new Promise(resolve=>{let timer;const done=ok=>{clearTimeout(timer);w.removeEventListener('message',answer);w.removeEventListener('error',fail);resolve(ok)};const answer=e=>{if(e.data.id==='!trial-ready')done(e.data.result?.banyan===banyanReady&&e.data.result?.pump===pumpReady)};const fail=()=>done(false);w.addEventListener('message',answer);w.addEventListener('error',fail);timer=setTimeout(fail,15000);w.postMessage({id:'!trial-ready'})})));
    if(checks.some(ok=>!ok)){for(const w of workers)w.terminate();const url=new URL(location.href);url.searchParams.delete('banyan');url.searchParams.delete('pump');location.replace(url);return;}
  }
  const stream = new Stream({ tiles: world.index.tiles, landmarks, workers, renew: helper, collision: sim.collision, scene, town: map2d });
  for (const key of [...SLOTS.keys(), ...(pilot.surface ? PILOT_SLOTS.keys() : [])]) stream.request(`=${key}:${materials.sizeOf(key)}`, -600, (maps) => materials.set(key, maps), { needed: true });
  stream.request(`=cloth:${materials.sizes.small}`, -600, ({ data }) => materials.setCloth(data), { needed: true });
  stream.request('#signs', -590, (atlas) => renderer.setSigns(atlas));
  const people = new People(gl, scene, renderer, { CHARACTERS, paletteOf }, animals);
  const needed = { needed: true }; // whoever walks about must be seen
  stream.request('&clips', -580, ({ data }) => { people.casts[0].table = data; }, needed);
  for (const name of CHARACTERS) stream.request(`&${name}`, -570, ({ lods }) => people.define(name, lods), needed);
  // The animals come in when all of them can be drawn. Without them the town opens all the same.
  const arrived = () => { if (people.complete(1)) sim.admit(herdWith({ seed: 'puri', density: settings.people })); };
  stream.request('&animals:clips', -400, ({ data }) => { people.casts[1].table = data; arrived(); });
  for (const name of animals.CHARACTERS) stream.request(`&animals:${name}`, -390, ({ lods }) => { people.define(name, lods); arrived(); });

  const places = placesOf(landmarks);
  const mappedWalls=await mappedWallLines(world);
  app = {
    world, sim, stream, renderer, scene, map2d, materials, people, places,
    direct: new Map(DIRECT_IDS.map((id) => [id, directDestination(id, landmarks, places, sim)]).filter(([, target]) => target)),
    textures: materials.sizes.big, // stays when the materials themselves have been let go
    vehicles: new Vehicles(gl, scene, { rigs, poseRig, types: VEHICLE_TYPES, specs: SPECS, own: pilot.bicycle ? pilotRigs : {} }), riders: new Riders(SPECS), body: new OwnBody(SPECS),
    mini: new MiniMap(el('minimap'), { segments: roads.segments, landmarks }),
    timer: new GpuTimer(gl, (number, parts) => log.gpu(number, parts)),
    map: new MapView(el('map-canvas'), { segments: roads.segments, flyovers:roads.flyovers, tracks:roads.tracks, walls:mappedWalls, areas, coast, closed: sim.mobility.policy.zones, ring: coverage.ring, places, details: {keys:world.entries.keys(), readTile:key=>world.json('tiles/'+key+'.json'),status:s=>write(el('map-detail-status'),s),inspect:s=>write(el('map-detail-source'),s)} }, choose),
  };
  if (app.vehicles.missing.length) world.notes.push(`Vehicles without a model, not shown: ${app.vehicles.missing.join(', ')}.`);
  if (!sim.traffic.ready) world.notes.push(`No traffic: ${sim.traffic.reason}`);
  for (const id of ['start-destination', 'menu-destination']) {
    el(id).replaceChildren(...[...app.direct.values()].map((target) =>
      Object.assign(document.createElement('option'), { value: target.id, textContent: target.name })));
  }
  el('menu-direct').disabled = app.direct.size === 0;
  renderer.timer = app.timer;
  if (renderer.caps.software) {
    write(el('card-note'), `This browser draws without the graphics card (${renderer.caps.card}). That is far too slow for walking about. Check that hardware acceleration is switched on in the settings of the browser.`);
    show(el('card-note'), true);
  }
  wireButtons();
  applySettings();
  resize();
  watchSize();
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) return;
    if (doing === 'walking') pause();
    else sound?.scape.pause(); // also while loading, or in the settings; it goes on only when the player presses something
  });
  window.addEventListener('pagehide', (e) => {
    if (jagaPending) jagaPending.abort();
    if (jagaRoom) closeJagamohana();
    if (nataRoom) closeNata();
    if (doing === 'walking') save();
    if (e.persisted) sound?.scape.pause();
    else endSound();
  });

  requestAnimationFrame(frame);
  const saved = store.read('state');
  let placed = null;
  if (Number.isFinite(saved?.walker?.x) && Number.isFinite(saved.walker.z)) {
    placed = await goTo(saved);
    if (placed.ok) show(el('go-on'), true);
    else hud.say(`The saved place could not be used: ${reasonText(placed.reason)}`);
  }
  if (!placed?.ok) {
    placed = await goTo(atStart());
    if (!placed.ok) throw new Error(`The start is not free: ${placed.reason}`);
  }
  el('go-on').disabled = el('go-new').disabled = false;
  el('go-direct').disabled = app.direct.size === 0;
  el(el('go-on').hidden ? 'go-new' : 'go-on').focus();
}

boot().catch(trouble);
