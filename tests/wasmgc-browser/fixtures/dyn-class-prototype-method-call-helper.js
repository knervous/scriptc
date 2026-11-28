class Loader {
  constructor(n) { this.n = n; }
  declared(x) { return x + this.n; }
}
Loader.prototype.load = async function (x) { await null; return x * this.n; };
Loader.prototype.scale = function (x) { return x * this.n; };
Loader.prototype.fail = async function () { await null; throw new RangeError("bad " + this.n); };
class Sub extends Loader {}
// Untyped receivers: one call site sees several classes and a plain object with the same method name.
function callLoad(o, x) { return o.load(x); }
function callScale(o, x) { return o.scale(x); }
export async function run() {
  const l = new Loader(2), s = new Sub(3);
  const plain = { n: 10, load: async (x) => x - 1, scale(x) { return x * this.n; } };
  const out = [];
  out.push(await callLoad(l, 3), await callLoad(s, 3), await callLoad(plain, 3), await l.load(4));
  out.push(callScale(l, 5), callScale(s, 5), callScale(plain, 5), l.declared(1));
  try { await l.fail(); } catch (e) { out.push(e.name + ":" + e.message); }
  // A later assignment replaces the method for every instance.
  Loader.prototype.scale = function (x) { return -x; };
  out.push(callScale(l, 5), callScale(s, 6));
  // An own property shadows the prototype's.
  s.scale = (x) => "own" + x;
  out.push(callScale(s, 7), callScale(l, 7));
  // A name that is nowhere: the TypeError Node gives.
  try { callScale({}, 1); } catch (e) { out.push(e.name); }
  return out.join(",");
}
