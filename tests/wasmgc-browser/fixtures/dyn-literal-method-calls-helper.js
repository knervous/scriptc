// Method calls on objects that literals build (dyn-literal-method-calls.ts).
export function tallyOf(step) {
  let total = 0;
  function nudge(by) { total += by ?? step; return total; }
  return {
    tally(n) { return nudge(n); },
    get value() { return total; },
    rewind() { total = 0; return this; },
    whoAmI(tag) { return `${tag}:${total}:${this === undefined ? "none" : typeof this}`; },
    explode(text) { throw new RangeError(`bad ${text}`); },
  };
}

export class Ledger {
  constructor(start) { this.start = start; }
  entries() { return this.start; }
}

export function reroute(target, name, value) { target[name] = value; }

export function inherited(base) {
  const child = Object.create(base);
  return child.tally(1) + child.whoAmI("child").length;
}

export function receivers(kind) {
  const holder = kind === 0 ? null : kind === 1 ? undefined : kind === 2 ? 42 : {};
  try { return String(holder.tally(1)); } catch (e) { return `${e.constructor.name}: ${e.message}`; }
}

export function nonFunctionMember() {
  const o = tallyOf(1);
  reroute(o, "ta" + "lly", 5);
  try { return String(o.tally(1)); } catch (e) { return `${e.constructor.name}: ${e.message}`; }
}
