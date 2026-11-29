function make(k) {
  class Local {
    constructor(v) { this.v = v; }
    sum() { return this.v + k; }
    get twice() { return this.v * 2 + k; }
    static tag = "t" + k;
    static count = 0;
    static bump() { return ++this.count; }
  }
  return Local;
}
function mixin(k, extra) {
  class Inner {
    constructor(v) { this.v = v; }
    sum() { return this.v + k; }
    static tag = "inner" + k;
  }
  return class extends Inner {
    constructor(v) { super(v); this.extra = extra; }
    sum() { return super.sum() * 10 + this.extra; }
  };
}
export function run() {
  const out = [];
  const A = make(1), B = make(2);
  out.push(["distinct", A === B, typeof A, A.name].join(","));
  const a = new A(5), b = new B(5);
  out.push(["captures", a.sum(), b.sum(), a.twice, b.twice].join(","));
  out.push(["instanceof", a instanceof A, a instanceof B, b instanceof B, b instanceof A].join(","));
  out.push(["statics", A.tag, B.tag].join(","));
  A.bump(); A.bump(); B.bump();
  out.push(["statics after", A.count, B.count].join(","));
  out.push(["proto", Object.getPrototypeOf(a) === A.prototype, Object.getPrototypeOf(a) === B.prototype, Object.getPrototypeOf(b) === B.prototype].join(","));
  const M = mixin(1, 7), N = mixin(1, 8);
  const m = new M(3), n = new N(3);
  out.push(["mixin", m.sum(), n.sum(), m.extra, n.extra].join(","));
  const MB = Object.getPrototypeOf(M), NB = Object.getPrototypeOf(N);
  out.push(["subclass instanceof", m instanceof M, m instanceof N, n instanceof N, m instanceof A, MB === A].join(","));
  out.push(["subclass proto", Object.getPrototypeOf(m) === M.prototype, Object.getPrototypeOf(M.prototype) === MB.prototype, MB === NB, MB.name, MB.tag].join(","));
  out.push(["prototype method", M.prototype.sum.call(m), Object.getPrototypeOf(n).sum.call(n), typeof A.prototype.sum].join(","));
  return out;
}
