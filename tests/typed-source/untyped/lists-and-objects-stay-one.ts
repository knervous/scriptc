// What untyped code makes and typed code keeps is one object: writes on either side are seen on the other.
interface Rec { a: number; b?: string; names?: string[] }
class Point { x: number; constructor(x: number) { this.x = x; } }
const kept: { list: number[]; names: string[]; points: Point[]; rec: Rec; nested: Rec[]; map: Map<string, number>; pair: [string, number] } =
  { list: [], names: [], points: [], rec: { a: 0 }, nested: [], map: new Map(), pair: ["", 0] };
const id = (x: any): any => x;
const build = (...xs: any[]): any => { const out: any = []; for (const x of xs) out.push(x); return out; };
const object = (entries: any): any => { const o: any = {}; for (const [k, v] of entries) o[k] = v; return o; };

const list = build(1, 2);
kept.list = list;
list.push(3); kept.list.push(4);
console.log("list", kept.list === list, kept.list.join(), list.join());

const names = JSON.parse('["x"]');
kept.names = names;
names.push("y"); kept.names[0] = "z";
console.log("json list", kept.names === names, kept.names.join(), names.join());

const points = build(new Point(1));
kept.points = points;
kept.points.push(new Point(2)); points[0].x = 5;
console.log("instances", kept.points === points, points.length, kept.points[0].x, kept.points[0] === points[0]);

const rec = object([["a", 1]]);
kept.rec = rec;
rec.a = 7; kept.rec.b = "typed";
console.log("record", kept.rec === rec, kept.rec.a, rec.b, Object.keys(rec).join());

const inner = build("n"), outer = object([["a", 1], ["names", inner]]), nested = build(outer);
kept.nested = nested;
inner.push("m"); kept.nested[0].a = 9; kept.nested.push({ a: 3 });
console.log("nested", kept.nested[0] === outer, kept.nested[0].names === inner, kept.nested[0].names?.join(), outer.a, nested.length);

const map = id(new Map()); map.set("k", 1);
kept.map = map;
map.set("l", 2); kept.map.set("m", 3);
console.log("map", kept.map === map, [...kept.map.keys()].join(), map.size);

// Through a typed function that untyped code calls, and the result of an untyped function that typed code calls
const addTyped = (to: number[]): number[] => { to.push(to.length); return to; };
const add = id(addTyped), mine = build(5);
console.log("argument", add(mine) === mine, mine.join());
const held = build(6), give: () => number[] = id(() => held);
give().push(7);
console.log("result", give() === held, held.join());

// A loop of an untyped list whose callback hands the list to typed code
const loop = build(1, 2, 3), seen: any[] = [];
loop.forEach((n: any) => { if (n === 2) kept.list = loop; seen.push(n); });
console.log("loop", seen.join(), kept.list === loop);
const mapped = build(1, 2, 3).map((n: any, i: any, all: any) => { kept.list = all; return n * 2 + all.length; });
console.log("map callback", mapped.join());
const sorted = build(3, 1, 2);
sorted.sort((a: any, b: any) => { kept.list = sorted; return a - b; });
console.log("sort", sorted.join(), kept.list === sorted);
const walked = build(1, 2, 3), steps: any[] = [];
for (const n of walked) { if (n === 1) { kept.list = walked; kept.list.push(4); } steps.push(n); }
console.log("for of", steps.join(), kept.list === walked);
const summed = build(1, 2, 3);
console.log("reduce", summed.reduce((sum: any, n: any) => { kept.list = summed; return sum + n; }, 0), summed.findLast((n: any) => { kept.list = summed; return n < 3; }));
const entries = build(1, 2), pairs: any[] = [];
for (const [i, n] of entries.entries()) { kept.list = entries; pairs.push(i + n); }
console.log("entries", pairs.join());
