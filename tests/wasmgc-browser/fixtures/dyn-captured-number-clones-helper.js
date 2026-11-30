// A three-axis gauge over captured `let`s, written back through one shared closure (dyn-captured-number-clones.ts).
function weights(p, q, r) {
  const hp = p * 0.25, hq = q * 0.25, hr = r * 0.25;
  return [hp + hq * 2, hq - hr, hr * 3 - hp];
}

export function makeGauge(log) {
  let p = 0;
  let q = 0;
  let r = 0;
  let commits = 0;
  let mixed = [0, 0, 0];
  const commit = (a, b, c) => {
    p = a;
    q = b;
    r = c;
    commits++;
    const [u, v, w] = weights(a, b, c);
    mixed = [u, v, w];
  };
  const peek = () => `${typeof p}:${String(p)} ${typeof q}:${String(q)} ${typeof r}:${String(r)}`;
  log.peek = peek;
  return {
    get p() { return p; },
    set p(value) { commit(value, q, r); },
    get q() { return q; },
    set q(value) { commit(p, value, r); },
    get r() { return r; },
    set r(value) { commit(p, q, value); },
    get mixed() { return mixed.map((x) => (Object.is(x, -0) ? "-0" : String(x))).join(","); },
    get commits() { return commits; },
    put: commit,
  };
}

/** Writes the gauge's axes through its setters with whatever values it is given. */
export function writeAll(g, a, b, c) {
  g.p = a;
  g.q = b;
  g.r = c;
  return `${String(g.p)} ${String(g.q)} ${String(g.r)}`;
}

/** Reads every axis as a number the way untyped code would. */
export function sum(g) {
  return g.p + g.q + g.r;
}

/** A BigInt through a setter: stored, then the shared closure's arithmetic throws. */
export function bigWrite(g) {
  try { g.r = 3n; return "stored"; } catch (e) { return `${e.name}: ${typeof g.r} ${String(g.r)}`; }
}

/** Replaces one gauge's `p` accessor with another pair. */
export function replaceSetter(g) {
  const seen = [];
  Object.defineProperty(g, "p", { get() { return "replaced"; }, set(v) { seen.push(v); }, configurable: true });
  return () => seen.join();
}
