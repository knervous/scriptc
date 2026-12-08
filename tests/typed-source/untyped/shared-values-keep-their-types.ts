// What untyped code may do to a list or an object that typed code holds. A change the type has no room for may throw where
// JavaScript goes on, but nothing else may come out. The .copies file lists the values that can't be shared.
interface Point { x: number; y: number; note?: string }
interface Named { x: number; name: string }
class Keeper {
  list: number[] = []; point: Point = { x: 0, y: 0 }; named: Named = { x: 0, name: "" }; bag: Record<string, number> = {};
  keepList(l: number[]): void { this.list = l; }
  keepPoint(p: Point): void { this.point = p; }
  keepNamed(n: Named): void { this.named = n; }
  keepBag(b: Record<string, number>): void { this.bag = b; }
}
const k = new Keeper(), loose: any = k;
/** The step throws, or leaves what JavaScript leaves. */
function either(name: string, want: string, step: () => void, left: () => unknown[]): void {
  let threw = false;
  try { step(); } catch { threw = true; }
  const got = JSON.stringify(left());
  console.log(name, threw || got === want ? "ok" : got);
}
const l: any = [1, 2], p: any = { x: 1, y: 2, note: "n" };
loose.keepList(l); loose.keepPoint(p);
either("a string pushed", '[3,"x"]', () => { l.push("x"); }, () => [l.length, l[2]]);
console.log(k.list.length === l.length, typeof k.list[0]);
either("a string stored", '["x"]', () => { l[0] = "x"; }, () => [l[0]]);
either("an element deleted", "[false]", () => { delete l[1]; }, () => [1 in l]);
either("a string in a number field", '["s"]', () => { p.x = "s"; }, () => [p.x]);
either("a required field deleted", "[false]", () => { delete p.y; }, () => ["y" in p]);
l.tag = "t"; delete p.note; p.extra = 5;
console.log(l.tag, "note" in p, k.point.note === undefined, p.extra, Object.keys(p).at(-1));

const twice: any = { x: 1, y: 2, name: "n" };
loose.keepPoint(twice); loose.keepNamed(twice);
loose.keepBag(p);
const bag: any = { x: 1, y: 2 };
loose.keepBag(bag);
loose.keepPoint(Object.freeze(JSON.parse('{"x":1,"y":2}')));
loose.keepPoint({ get x() { return 1; }, y: 2 } as any);
const child: any = Object.create({ x: 1 });
child.y = 2;
loose.keepPoint(child);
const marked: any = { x: 1, y: 2 };
marked[Symbol("s")] = 3;
loose.keepPoint(marked);
const inner: any = [1], pair: any = { a: inner, b: inner };
const typed = pair as { a: number[]; b: number[] };
console.log(typed.a.length, k.point.x, k.named.name);
