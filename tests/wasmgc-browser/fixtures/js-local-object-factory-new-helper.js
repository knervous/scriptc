// @ts-nocheck: checkJs refuses `new` on a function that returns a value, which JavaScript allows
// Factories declared inside a function and called with `new`: each returns an object literal whose methods close over
// the factory's locals, and whose own `this` is that object.
export function makeState(log) {
  function Buffer(name, start) {
    let value = start;
    let locked = false;
    return {
      set: function (v) { if (!locked && value !== v) { value = v; log.push(`${name}=${v}`); } },
      lock: function (on) { locked = on; },
      reset: function () { locked = false; this.set(start); },
      get: function () { return value; },
    };
  }
  function Pair(a, b) {
    if (a === b) return { same: true, a, b };
    return { same: false, a, b };
  }
  const color = new Buffer("color", 0);
  const depth = new Buffer("depth", 1);
  return { color, depth, pair: new Pair(color.get(), depth.get()) };
}
export function run() {
  const log = [];
  const state = makeState(log);
  state.color.set(3);
  state.color.lock(true);
  state.color.set(4);
  state.depth.set(1);
  state.depth.set(2);
  state.color.reset();
  return `${log.join(",")} ${state.color.get()} ${state.depth.get()} ${state.pair.same} ${state.pair.b}`;
}
