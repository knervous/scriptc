// Classes whose base is chosen at run time, beyond what is supported: the instance's own keys and constructor, the
// static prototype chain, an Error base, and a compiled class reached as a value (super() must construct it).
function make(P) { const Parent = P ?? Object; class D extends Parent {} return D; }
class Base { hi() { return "hi " + this.constructor.name; } }
export function run() {
  const out = [];
  const D = make(undefined), d = new D();
  d.y = 2;
  out.push([JSON.stringify(d), Object.keys(d).join(","), d.constructor === D, Object.getPrototypeOf(D) === Object].join(" "));
  const F = make(Error), f = new F("boom");
  out.push([f instanceof Error, f.message].join(" "));
  const E = make(Base), e = new E();
  out.push([e.hi(), e instanceof Base, e instanceof E].join(" "));
  return out.join("\n");
}
