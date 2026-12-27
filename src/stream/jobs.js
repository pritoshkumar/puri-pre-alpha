// Hands wanted pieces to a pool of workers, most urgent first. A piece that is no longer wanted when a worker becomes free
// is simply never built. A worker that crashes or stops answering is replaced, and what it was busy with goes to another
// one. Works with anything that has postMessage and onmessage, so it can be tested without threads.

const PATIENCE = 60000; // milliseconds without any answer; the slowest single piece takes about a second
const CRASHES = 2; // a job that was there when this many workers stopped is given up
const KNOWN = 12; // so many tiles and landmarks a worker is taken to remember; what it has worked out for one piece serves the next

/** The tile or landmark that a piece belongs to. */
const ownerOf = (id) => id.slice(0, (id.indexOf('/') + 1 || id.length + 1) - 1);

export class JobPool {
  /**
   * @param {Array<{postMessage(message: any): void, onmessage: any, onerror?: any, terminate?: () => void}>} workers
   * @param {{onDone: (id: string, result: any) => void, onFail: (id: string, reason: string) => void}} handlers
   * @param {object} [o]
   * @param {number} [o.depth] jobs a worker may have at once; 2 keeps it busy while a result is being fetched
   * @param {(() => any) | null} [o.renew] makes a worker in place of one that stopped
   * @param {number} [o.renewals] how often, in all
   * @param {() => number} [o.clock] milliseconds
   * @param {number} [o.patience]
   */
  constructor(workers, { onDone, onFail }, { depth = 2, renew = null, renewals = 4, clock = () => performance.now(), patience = PATIENCE } = {}) {
    Object.assign(this, { depth, renew, renewals, clock, patience, onDone, onFail });
    /** @type {Map<string, number>} id -> worker */
    this.running = new Map();
    /** How many workers stopped while they had this job. @type {Map<string, number>} */
    this.crashes = new Map();
    /** Why no worker is left, or null. */
    this.dead = null;
    this.last = clock();
    this.workers = workers.map(() => null);
    workers.forEach((worker, index) => this.#hire(index, worker));
  }

  #hire(index, worker) {
    const slot = { worker, load: 0, dead: false, silent: 0, /** @type {string[]} latest last */ known: [] };
    this.workers[index] = slot;
    worker.onmessage = ({ data }) => {
      if (this.workers[index] === slot) this.#finish(index, data);
    };
    worker.onerror = (event) => {
      if (this.workers[index] === slot) this.#lose(index, event?.message || 'it could not be started');
    };
  }

  #lose(index, reason) {
    const slot = this.workers[index];
    if (slot.dead) return;
    slot.dead = true;
    slot.load = 0;
    slot.worker.terminate?.();
    const jobs = [...this.running].filter(([, owner]) => owner === index).map(([id]) => id);
    for (const id of jobs) this.running.delete(id);
    if (this.renew && this.renewals > 0) {
      this.renewals--;
      this.#hire(index, this.renew());
    }
    if (this.workers.every((w) => w.dead)) this.dead = reason;
    for (const id of jobs) {
      const crashes = (this.crashes.get(id) ?? 0) + 1;
      // Whoever wants the job still does, so another worker gets it. That is all it takes.
      if (crashes < CRASHES) this.crashes.set(id, crashes);
      else {
        this.crashes.delete(id);
        this.onFail(id, `worker stopped: ${reason}`);
      }
    }
  }

  #finish(index, { id, error, result }) {
    const slot = this.workers[index];
    slot.silent = 0;
    if (this.running.get(id) !== index) return;
    this.running.delete(id);
    this.crashes.delete(id);
    slot.load--;
    if (error) this.onFail(id, error);
    else this.onDone(id, result);
  }

  #checkSilence() {
    const now = this.clock();
    const passed = Math.min(1000, now - this.last); // while the computer sleeps nobody can be expected to answer
    this.last = now;
    this.workers.forEach((w, index) => {
      if (w.dead || w.load === 0) return;
      w.silent += passed;
      if (w.silent > this.patience) this.#lose(index, `no answer for ${Math.round(this.patience / 1000)} seconds`);
    });
  }

  /** @param {Map<string, number>} wanted id -> priority */
  dispatch(wanted) {
    this.#checkSilence();
    let free = this.workers.reduce((sum, w) => sum + (w.dead ? 0 : this.depth - w.load), 0);
    if (free <= 0) return;
    const queue = [...wanted].filter(([id]) => !this.running.has(id)).sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1));
    for (const [id] of queue) {
      if (free-- <= 0) return;
      // An idle worker before a busy one, and among these one that knows the place.
      const owner = ownerOf(id);
      const cost = (w) => 2 * w.load + (w.known.includes(owner) ? 0 : 1);
      let best = -1;
      this.workers.forEach((w, i) => {
        if (!w.dead && w.load < this.depth && (best < 0 || cost(w) < cost(this.workers[best]))) best = i;
      });
      const slot = this.workers[best];
      slot.known = [...slot.known.filter((k) => k !== owner), owner].slice(-KNOWN);
      slot.load++;
      this.running.set(id, best);
      slot.worker.postMessage({ id });
    }
  }
}
