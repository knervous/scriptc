// Class values next to their instances: identity, names, constructors, `in`, keys after a delete.
class Shape { kind = "shape"; size = 1; area() { return this.size * this.size; } }
class Square extends Shape { kind = "square"; }
class Pair { left = 1; right = 2; sum() { return this.left + this.right; } }
function sameClass(a, b) { return a.constructor === b.constructor; }
function remove(o, k) { return delete o[k]; }
export function run(print) {
  const s = new Shape(), q = new Square(), r = new Square();
  const C = Shape, D = Square;
  print(`${C === Shape} ${D === Square} ${C === D} ${typeof C} ${typeof C.name} ${C.name} ${D.name} ${D.length}`);
  print(`${s.constructor === Shape} ${q.constructor === Square} ${sameClass(q, r)} ${sameClass(s, q)} ${q instanceof Shape} ${s instanceof Square}`);
  print(`${"kind" in q} ${"area" in q} ${"nothing" in q} ${Object.keys(q).join(",")} ${q.area()}`);
  const p = new Pair();
  remove(p, "left");
  print(`${"left" in p} ${Object.keys(p).join(",")}`);
  p.left = 5;
  print(`${"left" in p} ${Object.keys(p).join(",")} ${p.sum()}`);
  const pick = (flag) => (flag ? Shape : Square);
  print(`${pick(true) === Shape} ${pick(false) === Square} ${new (pick(false))().kind} ${new (pick(true))().area()}`);
}
