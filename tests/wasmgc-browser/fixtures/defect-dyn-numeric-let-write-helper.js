// A captured `let` that a numeric tuple element defines and an untyped value later overwrites (defect-dyn-numeric-let-write.ts).
function pairOf(a) { return [a * 2, a * 3]; }

export function makeDial() {
  let held = 0;
  const reload = () => { const t = pairOf(1); held = t[0]; };
  const put = (v) => { held = v; };
  return { get value() { return held; }, set value(v) { reload(); put(v); } };
}
