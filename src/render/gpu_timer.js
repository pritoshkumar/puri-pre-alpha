// How long the graphics card works on each part of a frame. Answers come a few frames late; without the extension there are
// none. Only one clock can run at a time, so the parts are measured one after the other.

const LATE = 6; // frames that may be under way; more are not measured, so as not to hold the card up

export class GpuTimer {
  /** @param {WebGL2RenderingContext} gl @param {(frame: number, parts: Record<string, number>) => void} [onFrame] milliseconds by part */
  constructor(gl, onFrame = () => {}) {
    this.gl = gl;
    this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    this.onFrame = onFrame;
    /** @type {Array<{frame: number, queries: Array<[string, WebGLQuery]>}>} */
    this.waiting = [];
    this.current = null;
    /** Milliseconds for a whole frame, smoothed; null until known. @type {number | null} */
    this.ms = null;
  }

  /** @param {number} [frame] its number in the frame log; without one nobody is told */
  begin(frame = NaN) {
    this.current = this.ext && this.waiting.length < LATE ? { frame, queries: [] } : null;
  }

  #stop() {
    if (this.current?.queries.length) this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
  }

  /** From here on the time belongs to this part. */
  part(name) {
    if (!this.current) return;
    this.#stop();
    const query = this.gl.createQuery();
    this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, query);
    this.current.queries.push([name, query]);
  }

  end() {
    const { gl, ext, waiting } = this;
    if (!ext) return;
    this.#stop();
    if (this.current?.queries.length) waiting.push(this.current);
    this.current = null;
    const done = [];
    while (waiting.length > 1 && gl.getQueryParameter(waiting[0].queries.at(-1)[1], gl.QUERY_RESULT_AVAILABLE)) done.push(waiting.shift());
    // The card may have changed its clock while these were measured. That can only be asked after the answers have arrived, and then it
    // holds for all that were under way.
    if (gl.getParameter(ext.GPU_DISJOINT_EXT)) for (const item of [...done, ...waiting]) item.spoilt = true;
    for (const { frame, queries, spoilt } of done) {
      const parts = {};
      for (const [name, query] of queries) {
        parts[name] = (parts[name] ?? 0) + gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6;
        gl.deleteQuery(query);
      }
      if (spoilt) continue;
      const ms = Object.values(parts).reduce((s, v) => s + v, 0);
      this.ms = this.ms === null ? ms : this.ms + (ms - this.ms) * 0.1;
      this.onFrame(frame, parts);
    }
  }
}
