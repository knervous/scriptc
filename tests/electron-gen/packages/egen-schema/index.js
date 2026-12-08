// What a schema package does: classes built by a factory whose base is picked at run time, per-instance state behind a
// hidden property, shared setup run once per trait, arrays a constructor keeps for later, and standard constructors
// held as values.
function define(name, setup, options) {
  const Parent = options?.Parent ?? Object;
  class Definition extends Parent {}
  Object.defineProperty(Definition, "name", { value: name });
  function start(inst, def) {
    if (!inst.core) Object.defineProperty(inst, "core", { value: { traits: new Set() }, enumerable: false });
    if (inst.core.traits.has(name)) return;
    inst.core.traits.add(name);
    setup(inst, def);
  }
  function Kind(def) {
    const inst = options?.Parent ? new Definition() : this;
    start(inst, def);
    return inst;
  }
  Object.defineProperty(Kind, "name", { value: name });
  Object.defineProperty(Kind, "start", { value: start });
  return Kind;
}
const Base = define("Base", (inst, def) => {
  inst.core.def = def;
  const checks = [...(inst.core.def.checks ?? [])];
  if (inst.core.traits.has("Check")) checks.unshift(inst);
  for (const check of checks) for (const attach of check.attach) attach(inst);
  if (checks.length === 0) inst.run = (value) => inst.parse(value);
  else inst.run = (value) => checks.filter((check) => !check.ok(inst.parse(value))).map((check) => check.name).join() || "ok";
});
const Text = define("Text", (inst, def) => {
  Base.start(inst, def);
  inst.parse = (value) => String(value);
});
const Failure = define("Failure", (inst, def) => {
  inst.name = "Failure";
  inst.message = def;
  inst.toString = () => `failure ${def}`;
}, { Parent: Error });

class Held { constructor(size) { this.size = size; } get length() { return this.size * 2; } }

export function schema() {
  const M = Map, E = TypeError;
  const map = new M([["a", 1]]), error = new E("bad");
  const checked = new Text({ checks: [{ name: "long", attach: [(inst) => { inst.seen = 1; }], ok: (text) => text.length > 2 }] });
  return [new Text({}).run(5), checked.run("ab"), checked.run("abc"), checked.seen, String(new Failure("f")), map.get("a"), error.message, error.name,
    new Held(4).length].join(" ");
}

export function fail(text) {
  throw new Failure(text);
}
