export function run() {
  const a = make(2);
  a.m = () => "own";
  const own = a.m();
  delete a.m;
  console.log(own, a.m());
  console.log("n" in a, a.n, Object.keys(a).join());
  delete a.n;
  console.log("n" in a, a.n, Object.keys(a).join());
  a.extra = 1;
  delete a.extra;
  console.log("extra" in a, a.extra);
  const key = "tag";
  delete a[key];
  console.log(a.tag, Object.keys(a).length);
}
function make(n) {
  class Base { constructor() { this.n = n; this.tag = "t"; } m() { return "m" + n; } }
  class Item extends Base { m() { return "i" + super.m(); } }
  return new Item();
}
