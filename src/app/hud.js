// What is written over the picture during the walk. Touches the document only when something changes.

import { arrivedText, controlsFor, distanceText, nearText, noticeText, offerText, ridesText } from './words.js';

const STAY = 4.5; // seconds a message stays
const AGAIN = 6; // seconds before the same message may come again
const MOST = 3; // messages at once
const READING = [5, 0.05]; // seconds an answer stays: at least, and for every letter

/** Set a text only if it is a new one: every write costs layout. */
export function write(node, text) {
  if (node.textContent !== text) node.textContent = text;
}

export function show(node, visible) {
  if (node.hidden === visible) node.hidden = !visible;
}

export class Hud {
  /** @param {(id: string) => any} el finds elements of index.html */
  constructor(el) {
    this.el = el;
    /** @type {Array<{text: string, until: number, node: any}>} */
    this.messages = [];
    /** When a text was last said. @type {Map<string, number>} */
    this.said = new Map();
    this.time = 0;
    this.answered = 0; // until when the answer to "What is this?" stays
    this.helping = null; // state whose keys are listed, null: the list is away
  }

  /** The answer to "What is this?"; the same one again puts it away. @param {import('./what_is.js').Answer} answer */
  answer({ title, lines }) {
    const { el } = this;
    const box = el('what-lines');
    const texts = lines.flat();
    const same = !el('what').hidden && el('what-title').textContent === title && [...box.children].map((n) => n.textContent).join() === texts.join();
    this.answered = same ? 0 : this.time + READING[0] + READING[1] * texts.join('').length;
    write(el('what-title'), title);
    box.replaceChildren(...texts.map((t, i) => Object.assign(box.ownerDocument.createElement(i % 2 ? 'dd' : 'dt'), { textContent: t })));
    show(el('what'), !same);
    show(el('aim'), !same);
  }

  /** Call up the list of keys, or put it away. @param {string} state of the simulation */
  help(state) {
    this.#keys(this.helping === null ? state : null);
  }

  #keys(state) {
    if (state === this.helping) return;
    this.helping = state;
    const box = this.el('help');
    show(box, state !== null);
    if (state === null) return;
    const make = (tag, textContent) => Object.assign(box.ownerDocument.createElement(tag), { textContent });
    box.replaceChildren(...controlsFor(state).flatMap(([key, what]) => [make('dt', key), make('dd', what)]));
  }

  /** Tell the player something once; repeating it soon afterwards does nothing. */
  say(text) {
    if (!text || this.time - (this.said.get(text) ?? -Infinity) < AGAIN) return;
    this.said.set(text, this.time);
    const box = this.el('messages');
    const node = box.ownerDocument.createElement('p');
    node.textContent = text;
    box.append(node);
    this.messages.push({ text, until: this.time + STAY, node });
    while (this.messages.length > MOST) this.messages.shift().node.remove();
  }

  /** @param {any[]} notices from Simulation.notices */
  tell(notices) {
    for (const n of notices) this.say(noticeText(n));
  }

  /**
   * Called a few times per second; `dt` since the last call.
   * @param {number} dt
   * @param {object} now
   * @param {any[]} [now.rides] vehicles that wait farther off, see Simulation.rides(), wanted unless `offer` can be taken; at: where the player is
   */
  update(dt, { place, offer, guide, yaw, speed, waiting, state = 'foot', rides = [], at = null }) {
    const { el } = this;
    this.time += dt;
    while (this.messages.length && this.messages[0].until < this.time) this.messages.shift().node.remove();
    if (this.answered < this.time) {
      show(el('what'), false);
      show(el('aim'), false);
    }

    write(el('street'), place.street?.en ?? place.street?.or ?? '');
    write(el('street-odia'), place.street?.en && place.street.or ? place.street.or : '');
    // The nearest thing with a name is only said where the street itself has none.
    write(el('street-near'), place.street?.named === false ? nearText(place.near) : '');
    write(el('zone'), place.onFootOnly ? 'Inside the temple walls: on foot only, no vehicles' : place.closed ? 'No vehicles here' : '');

    show(el('prompt'), offer !== null);
    if (offer) {
      const { key, text, note } = offerText(offer, guide.target ? (guide.target.name ?? 'the chosen place') : null);
      show(el('prompt-key'), key);
      write(el('prompt-text'), text);
      write(el('prompt-note'), waiting ? 'The driver is thinking about the way' : note);
    }

    // Nothing within reach, or nothing that can be got into now: say what waits farther off. Under a refusal it is one more line of
    // the prompt, and never the vehicle that was just refused.
    const others = at === null || offer?.ok ? [] : rides.filter((r) => !(r.id === offer?.id && r.action === offer?.action));
    const farther = others.length ? ridesText(others, { ...at, yaw }) : '';
    const [here, gone] = offer ? ['prompt-rides', 'rides'] : ['rides', 'prompt-rides'];
    show(el(here), farther !== '');
    if (farther) write(el(here), farther);
    show(el(gone), false);
    if (this.helping !== null) this.#keys(state);

    show(el('way'), guide.target !== null);
    if (guide.target) this.#way(guide, yaw, state, at);
    show(el('speed'), speed !== null);
    if (speed !== null) write(el('speed'), `${Math.round(speed * 3.6)} km/h`);
  }

  #way(guide, yaw, state, at) {
    const { el } = this;
    const { target, next, problem, arrived, remaining, route } = guide;
    show(el('way-arrow'), route !== null && !arrived);
    write(el('way-name'), target.name ?? 'Chosen place');
    if (problem) write(el('way-text'), problem);
    else if (arrived) write(el('way-text'), arrivedText(guide, state, at));
    else {
      write(el('way-text'), `${distanceText(remaining)}${next ? ` · in ${distanceText(next.in)}: ${next.text}` : ''}`);
      // Direction of the way, not of the destination: it points along the street.
      const angle = guide.heading === null ? 0 : guide.heading + yaw;
      const turn = `rotate(${Math.round((angle * 180) / Math.PI)}deg)`;
      if (el('way-arrow').style.transform !== turn) el('way-arrow').style.transform = turn;
    }
  }
}
