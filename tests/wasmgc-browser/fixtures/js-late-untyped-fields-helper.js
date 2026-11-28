// Fields a class first assigns outside its constructor's top level, from untyped values: in a method, in a nested block
// of the constructor, and through a helper.
export class Material {
  constructor(options) {
    this.name = "base";
    if (options !== undefined && options.shade !== undefined) this.shade = options.shade;
  }
  setValues(json) {
    if (json.rough !== undefined) this.rough = json.rough;
    if (json.tag !== undefined) assignTag(this, json.tag);
  }
  copy(source) {
    this.name = source.name;
    this.link = source.link;
    return this;
  }
  describe() { return `${this.name} rough=${this.rough} shade=${this.shade} tag=${this.tag} link=${this.link === undefined ? "none" : this.link.name}`; }
}
function assignTag(target, tag) { target.tag = tag; }
/** @param {any} json */
export function made(json) {
  const m = new Material(json);
  const before = m.describe();
  m.setValues(json);
  return `${before} | ${m.describe()} | ${Object.keys(m).join(",")}`;
}
export function copied() {
  const a = new Material({ shade: 2 });
  a.setValues({ rough: 0.25 });
  const b = new Material().copy(a);
  b.link = a;
  return `${b.describe()} ${"rough" in b} ${new Material().copy(b).link.name}`;
}
