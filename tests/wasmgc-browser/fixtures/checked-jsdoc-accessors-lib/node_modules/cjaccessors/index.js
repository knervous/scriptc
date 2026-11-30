let stored = 0;

/**
 * @param {number} v
 */
function setValue(v) { stored = v * 2; }

/** @returns {number} */
function getValue() { return stored + 1; }

/**
 * @param {string} s
 */
function describe(s) { return "<" + s + ">"; }

class C {
  get label() { return describe("c"); }
  set label(x) { stored = x; }
}

export function run(log) {
  const o = {};
  Object.defineProperty(o, "v", { get: getValue, set: setValue, configurable: true });
  o.v = 3;
  log(String(o.v) + " " + stored);
  o.v = "4";
  log(String(o.v) + " " + stored);
  o.v = { valueOf() { log("valueOf ran"); return 5; } };
  log(String(o.v) + " " + stored);
  o.v = "x";
  log(String(o.v) + " " + stored);
  Object.defineProperty(o, "d", { get: describe });
  log(o.d);
  const c = new C();
  c.label = 9;
  log(c.label + " " + stored);
}
