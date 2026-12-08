// A program's number arrays crossing into a host call from untyped JavaScript (number-array-crossing.ts): a DOMMatrix
// made from a sequence keeps NaN, the infinities and negative zero as a browser's does, whether the array is a
// literal, bound to a variable, computed, or of mixed element types, and so does an object's member.
const num = (v) => (Object.is(v, -0) ? "-0" : String(v));
const show = (m) => [m.a, m.b, m.c, m.d, m.e, m.f].map(num).join(",");

export function lines() {
  const bound = [NaN, -0, 0, 1, Infinity, -Infinity];
  const computed = [];
  for (const v of [0 / 0, -1 * 0, 0, 1, 1 / 0, -1 / 0]) computed.push(v);
  const sixteen = new DOMMatrix([NaN, -0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, Infinity, -Infinity, 0, 1]);
  return [
    `literal ${show(new DOMMatrix([NaN, -0, 0, 1, Infinity, -Infinity]))}`,
    `bound ${show(new DOMMatrix(bound))}`,
    `computed ${show(new DOMMatrix(computed))}`,
    `mixed ${show(new DOMMatrix([NaN, "-0", 0, 1, "Infinity", -Infinity]))}`,
    `sixteen ${show(sixteen)} m44 ${sixteen.m44}`,
    `object ${show(DOMMatrix.fromMatrix({ a: NaN, b: -0, e: Infinity, f: -Infinity }))}`,
    `point ${num(new DOMPoint(NaN, -0, Infinity, -Infinity).y)} ${new DOMMatrix().transformPoint({ x: NaN, y: Infinity }).x}`,
  ];
}
