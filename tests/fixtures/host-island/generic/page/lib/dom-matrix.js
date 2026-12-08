// DOMMatrix, DOMMatrixReadOnly, DOMPoint and DOMPointReadOnly from untyped JavaScript (dom-matrix.ts), as a library
// that composes layer transforms uses them: CSS transform strings and number lists, the 2D flag, products, inverses,
// points, the Self forms, setters, the read-only interfaces, the statics and the errors. Values a rotation or a tangent
// leaves a last-bit apart are printed rounded.
const round = (v) => {
  const r = Math.round(v * 1e6) / 1e6;
  return Object.is(r, -0) ? 0 : r;
};
const errorName = (f) => {
  try {
    f();
    return "no error";
  } catch (e) {
    return e.name;
  }
};

export function lines() {
  const out = [];
  const identity = new DOMMatrix();
  out.push(`identity ${identity} 2d ${identity.is2D} identity ${identity.isIdentity}`);
  out.push(`string ${new DOMMatrix("translate(10px, 20px) scale(2)")}`);
  out.push(`none ${new DOMMatrix("none")} empty ${new DOMMatrix("")}`);
  out.push(`six ${new DOMMatrix([1, 2, 3, 4, 5, 6])}`);
  const sixteen = new DOMMatrix([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 7, 8, 0, 1]);
  out.push(`sixteen ${sixteen} 2d ${sixteen.is2D} identity ${sixteen.isIdentity} e ${sixteen.e} f ${sixteen.f}`);
  const rotated = new DOMMatrix("rotate(90deg)");
  out.push(`rotate ${[rotated.a, rotated.b, rotated.c, rotated.d].map(round).join(",")} 2d ${rotated.is2D}`);
  const turned = new DOMMatrix().rotate(30);
  out.push(`rotate method ${[turned.a, turned.b, turned.c, turned.d].map(round).join(",")}`);
  out.push(`skewX ${round(new DOMMatrix().skewX(45).c)}`);
  out.push(`inch ${new DOMMatrix("translate(1in, 0)").e} 3d ${new DOMMatrix("translate3d(1px, 2px, 0)").is2D}`);
  out.push(`numbers ${new DOMMatrix([0.1, 0, 0, 1e-7, 1e21, 0])}`);

  const a = new DOMMatrix().translate(10, 20);
  const b = new DOMMatrix().scale(2, 3);
  out.push(`multiply ${a.multiply(b)} reversed ${b.multiply(a)}`);
  out.push(`scale origin ${new DOMMatrix().scale(2, 2, 1, 10, 10)}`);
  out.push(`inverse ${new DOMMatrix([2, 0, 0, 4, 10, 20]).inverse()}`);
  const singular = new DOMMatrix([0, 0, 0, 0, 0, 0]).inverse();
  out.push(`singular 2d ${singular.is2D} m11 ${singular.m11} m44 ${singular.m44}`);
  out.push(`3d ops translate ${new DOMMatrix().translate(1, 2, 3).is2D} scale ${new DOMMatrix().scale(2).is2D} rotateX ${new DOMMatrix().rotate(10, 0).is2D}`);

  const m = new DOMMatrix([2, 0, 0, 4, 10, 20]);
  const p = m.transformPoint({ x: 1, y: 2 });
  const q = m.transformPoint(new DOMPoint(1, 2));
  out.push(`point ${p.x},${p.y},${p.z},${p.w} ${q.x},${q.y},${q.z},${q.w} is DOMPoint ${p instanceof DOMPoint}`);
  out.push(`float64 ${Array.from(new DOMMatrix([1, 2, 3, 4, 5, 6]).toFloat64Array()).join(",")}`);

  const self = new DOMMatrix();
  const same = self.translateSelf(5, 6);
  out.push(`self same ${same === self} ${self}`);
  const pre = new DOMMatrix().translate(10, 0);
  pre.preMultiplySelf(new DOMMatrix().scale(2));
  out.push(`preMultiplySelf ${pre}`);
  const set = new DOMMatrix();
  set.setMatrixValue("scale(3)");
  out.push(`setMatrixValue ${set}`);
  const flags = new DOMMatrix();
  flags.m13 = 0;
  const kept = flags.is2D;
  flags.m13 = 1;
  const cleared = flags.is2D;
  flags.m13 = 0;
  out.push(`setters ${kept} ${cleared} ${flags.is2D}`);
  const lettered = new DOMMatrix();
  lettered.a = 3;
  lettered.f = 7;
  out.push(`letters ${lettered} m11 ${lettered.m11} m42 ${lettered.m42}`);

  const ro = new DOMMatrixReadOnly([1, 0, 0, 1, 3, 4]);
  out.push(`readonly ${ro} is DOMMatrix ${ro instanceof DOMMatrix} is readonly ${ro instanceof DOMMatrixReadOnly} matrix is readonly ${identity instanceof DOMMatrixReadOnly}`);
  out.push(`readonly translate is DOMMatrix ${ro.translate(1, 1) instanceof DOMMatrix} translateSelf ${typeof ro.translateSelf}`);
  out.push(`fromMatrix ${DOMMatrix.fromMatrix({ a: 2, d: 2 })} 3d ${DOMMatrix.fromMatrix({ m33: 2 }).is2D}`);
  out.push(`json keys ${Object.keys(new DOMMatrix().toJSON()).join(",")}`);

  out.push(`errors relative ${errorName(() => new DOMMatrix("translate(1em)"))} unknown ${errorName(() => new DOMMatrix("bogus(1)"))} three ${errorName(() => new DOMMatrix([1, 2, 3]))} conflict ${errorName(() => DOMMatrix.fromMatrix({ a: 1, m11: 2 }))}`);

  const origin = new DOMPoint();
  out.push(`DOMPoint ${origin.x},${origin.y},${origin.z},${origin.w}`);
  const moved = new DOMPoint(1, 2).matrixTransform(new DOMMatrix("translate(5px, 6px)"));
  moved.x = 9;
  out.push(`matrixTransform ${moved.x},${moved.y},${moved.z},${moved.w} readonly ${new DOMPointReadOnly(1, 2) instanceof DOMPointReadOnly} ${new DOMPointReadOnly(1, 2) instanceof DOMPoint}`);
  out.push(`point json ${JSON.stringify(new DOMPoint(1, 2, 3, 4).toJSON())}`);
  return out;
}
