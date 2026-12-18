// A conditional spread of a name an earlier contributor already gave: the arm
// that lacks it keeps the earlier value, and later contributors still win.
// (A member built with an accessor keeps the literal off the checked-dynamic
// copy.)
interface Frame { readonly left: number; right: number }
let reads = 0;
const frame: Frame = { get left() { reads++; return 2; }, right: 3 };
interface Style { fill?: string; width?: number; dashed?: boolean; tag?: string; base: number; frame: Frame }
const look = (mode: string, extra: Partial<Style> | undefined, w: number): Style => {
  const style = {
    base: 1,
    width: w,
    ...(mode === "bold" ? { dashed: false, width: w * 3 } : undefined),
    ...(mode === "thin" ? { width: w / 2 } : undefined),
    ...(mode === "bold" ? { fill: "black" } : {}),
    ...(mode !== "plain" ? {} : { fill: "none" }),
    ...extra,
    ...(mode === "tagged" ? { tag: "t" } : undefined),
    frame,
  } as Style;
  return style;
};
const extras: (Partial<Style> | undefined)[] = [undefined, { width: 9 }, { fill: "red", tag: "x" }];
for (const mode of ["bold", "thin", "plain", "tagged"]) {
  for (const extra of extras) {
    const s = look(mode, extra, 4);
    console.log(mode, JSON.stringify(extra), s.width, s.fill, s.dashed, s.tag, s.base, s.frame.left + s.frame.right, "fill" in s, "dashed" in s);
  }
}
let calls = 0;
const v = (n: number): number => { calls++; return n; };
const order = { a: v(1), ...(calls > 0 ? { a: v(2) } : {}), ...(calls > 5 ? { a: v(3) } : {}) };
console.log("order", order.a, calls, "reads", reads);
export {};
