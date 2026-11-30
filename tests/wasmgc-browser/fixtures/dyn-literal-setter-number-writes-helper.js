// A dial whose `level` accessor a literal defines over a captured binding (dyn-literal-setter-number-writes.ts).
export function makeDial() {
  let level = 0;
  let writes = 0;
  const note = (v) => { level = v; writes++; };
  return {
    get level() { return level; },
    set level(v) { note(v); },
    get writes() { return writes; },
  };
}

/** Replaces the dial's setter with another function (the getter too). */
export function replaceSetter(d) {
  const seen = [];
  const desc = { configurable: true, enumerable: true };
  desc.get = () => (seen.length ? seen[seen.length - 1] : "none");
  desc.set = (v) => { seen.push(v * 10); };
  Object.defineProperty(d, "level", desc);
  return () => seen.join(",");
}

/** Removes the accessor: later writes make a data property. */
export function deleteLevel(d) { delete d.level; return Object.keys(d).join(","); }

/** Turns the accessor into a data property. */
export function makeData(d) {
  Object.defineProperty(d, "level", { value: -1, writable: true, configurable: true, enumerable: true });
  return d.level;
}

/** A dial whose setter is the literal's own function but on an inheriting object. */
export function child(d) { return Object.create(d); }
