var TYPE_KEY, NAME_KEY, OTHER_KEY;
function init() {
  TYPE_KEY = Symbol.for("fixture.type");
  NAME_KEY = Symbol.for("fixture.name");
  OTHER_KEY = Symbol("other");
}
function split(slot, field, index) {
  const { as, [TYPE_KEY]: type, [NAME_KEY]: name, [field]: picked, [index]: atIndex, ...rest } = slot;
  return { as, type, name, picked, atIndex, rest };
}
export function run(out) {
  init();
  let reads = 0;
  const slot = { as: "span", [TYPE_KEY]: "div", [NAME_KEY]: "n", title: "t", 2: "two", [OTHER_KEY]: "kept", get counted() { reads++; return reads; } };
  const r = split(slot, "title", 2);
  out(`${r.as} ${r.type} ${r.name} ${r.picked} ${r.atIndex}`);
  out(`${Object.keys(r.rest).join(",")} ${r.rest[OTHER_KEY]} ${TYPE_KEY in r.rest} ${String(r.rest[NAME_KEY])} ${reads}`);
  const s = split({ [TYPE_KEY]: 1 }, "missing", 9);
  out(`${String(s.as)} ${s.type} ${String(s.picked)} ${Object.keys(s.rest).length}`);
}
