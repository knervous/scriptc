// @native-any-only: the production recipe's lane
// Views of one record that write through (the view-writes-* known defects are the ones that do not).
interface Opt { x?: number; a?: number }
interface Named { name: string }
interface Item extends Named { price: number }
interface Point { x: number; y: number }
{ const full = { a: 1, b: 2 }; const opt: Opt = full; opt.a = 9; console.log("more optional fields", full.a); }
{ const map = new Map<string, Point>([["a", { x: 1, y: 2 }]]); const got = map.get("a") as { x: number }; got.x = 9; console.log("map value", map.get("a")!.x); }
{ const item: Item = { name: "a", price: 1 }; const rename = (named: Named): void => { named.name = "b"; }; rename(item); console.log("base interface", item.name); }
{ const full = { a: 1, b: 2 }; const narrow: { a: number } = full; narrow.a = 9; console.log("assigned", full.a); }
{ const full = { a: 1, b: 2 }; const set = (narrow: { a: number }): void => { narrow.a = 9; }; set(full); console.log("passed", full.a); }
{ const full = { a: 1, b: 2 }; const box: { v: { a: number } } = { v: full }; box.v.a = 9; console.log("held in a field", full.a); }
{ const full = { a: 1, b: 2 }; const list: { a: number }[] = [full]; list[0]!.a = 9; console.log("held in a list", full.a); }
{ const full = { a: 1, b: 2 }; (full as { a: number }).a = 9; console.log("cast", full.a); }
{ const full = { a: 1, b: 2 }; (full as Record<string, unknown>)["a"] = 9; console.log("Record<string, unknown>", full.a); }
{ const point: Point = { x: 1, y: 2 }; const set = (part: Partial<Point>): void => { part.x = 9; }; set(point); console.log("Partial", point.x); }
{ const full = { a: 1, b: 2 }; const value: any = full; value.a = 9; console.log("any", full.a); }
export {};
