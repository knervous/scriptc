// A JavaScript class whose method reads another instance's `counts`, which the checker types `number | undefined`
// from the JSDoc, and consumes each read as a number.
export class Tally {
  constructor() {
    /** @type {Array<number>} */
    this.counts = [1, 0, 0, 1];
  }
  set(a, b, c, d) {
    const t = this.counts;
    t[0] = a; t[1] = b; t[2] = c; t[3] = d;
    return this;
  }
  /**
   * @param {Tally} a
   * @param {Tally} b
   * @return {Tally}
   */
  mix(a, b) {
    const p = a.counts, q = b.counts, t = this.counts;
    const first = p[0], last = p[3], mid = q[1], tail = q[2];
    t[0] = first - mid;
    t[1] = last * 2 + tail;
    t[2] = Math.max(first, tail) / (mid + 1);
    t[3] = -last;
    return this;
  }
  past() {
    const c = this.counts;
    const x = c[4], y = c[-1];
    return `${x} ${y} ${x === undefined} ${typeof y} ${x + 1}`;
  }
}
export function show(m) { return m.counts.map((v) => Object.is(v, -0) ? "-0" : `${v}`).join(","); }
export function shorten(m) { m.counts.length = 2; return m; }
