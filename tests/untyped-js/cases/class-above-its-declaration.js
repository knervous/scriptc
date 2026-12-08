// A class in a namespace function, used by functions above it.
var Ev; ((Ev2) => {
  function chain(f) { const cs = f(new Synth()); return (v) => { const r = cs.evaluate(v); return r === Halt ? "halt" : r; }; }
  Ev2.chain = chain;
  const Halt = Symbol("halt");
  class Synth {
    constructor() { this.steps = []; }
    map(fn) { this.steps.push(fn); return this; }
    filter(fn) { this.steps.push((v) => (fn(v) ? v : Halt)); return this; }
    evaluate(v) { for (const step of this.steps) { v = step(v); if (v === Halt) break; } return v; }
    is(x) { return x instanceof Synth; }
  }
  Ev2.isSynth = (x) => x instanceof Synth;
})(Ev || (Ev = {}));
const run = Ev.chain(($) => $.map((x) => x + 1).filter((x) => x > 2).map(String)); console.log(run(1), run(5)); Ev.chain(($) => { console.log(Ev.isSynth($), $.is($), $.is({}), Ev.isSynth(1)); return $; });
