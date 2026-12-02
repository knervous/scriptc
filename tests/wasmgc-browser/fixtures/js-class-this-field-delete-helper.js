// @ts-nocheck: like a bundle of untyped JavaScript, whose deletes the checker does not judge
class Holder {
  constructor(a, b) {
    this.first = a;
    this.second = b;
    this.third = "t";
  }
  drop() {
    delete this.first;
    delete this["third"];
  }
  dropOther(other) {
    delete other.second;
  }
  show() { return `${String(this.first)} ${String(this.second)} ${String(this.third)}`; }
}
export function run(out) {
  const h = new Holder(1, 2);
  h.drop();
  out(`${h.show()} ${"first" in h} ${"second" in h} ${Object.keys(h).join(",")}`);
  const g = new Holder(3, 4);
  h.dropOther(g);
  out(`${g.show()} ${Object.keys(g).join(",")} ${JSON.stringify(g)}`);
  h.first = "back";
  out(`${h.show()} ${Object.keys(h).join(",")}`);
}
