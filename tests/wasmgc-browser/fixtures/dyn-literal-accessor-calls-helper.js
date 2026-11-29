// Accessor reads and writes on objects that literals build (dyn-literal-accessor-calls.ts).
export function dialOf(start) {
  let level = start;
  let reads = 0;
  return {
    get level() { reads++; return level; },
    set level(v) { level = v < 0 ? 0 : v; },
    get reads() { return reads; },
    get owner() { return this === undefined ? "none" : typeof this; },
    get broken() { throw new RangeError("no reading"); },
    set broken(v) { throw new RangeError(`no writing ${v}`); },
    set onlySet(v) { level = v * 10; },
  };
}

export function readMany(d, n) { let total = 0; for (let i = 0; i < n; i++) total += d.level; return total; }
export function writeMany(d, n) { for (let i = 0; i < n; i++) d.level = i - 1; return d.level; }

export function redefined(d) {
  Object.defineProperty(d, "level", { get() { return -7; }, set(v) { this.seen = v; }, configurable: true });
  d.level = 3;
  return `${d.level} ${d.seen}`;
}

export function becameData(d) {
  Object.defineProperty(d, "level", { value: 11, writable: true, configurable: true });
  d.level = 12;
  return `${d.level} ${Object.getOwnPropertyDescriptor(d, "level").value}`;
}

export function setterOnly(d) {
  d.onlySet = 4;
  return `${String(d.onlySet)} ${d.level}`;
}

export function inherited(d) {
  const child = Object.create(d);
  child.level = 9;
  return `${child.level} ${d.level} ${Object.keys(child).length}`;
}

export function throwing(d) {
  const out = [];
  try { out.push(d.broken); } catch (e) { out.push(`${e.name}: ${e.message}`); }
  try { d.broken = 2; } catch (e) { out.push(`${e.name}: ${e.message}`); }
  return out.join(" | ");
}
