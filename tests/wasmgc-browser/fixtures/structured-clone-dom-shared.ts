// @world: dom-only
// structuredClone of a typed value holding one object twice, in a browser project: the copy holds one copy twice (the
// structured clone algorithm copies each object once), in records and arrays alike.
interface P { x: number }
interface Pair { a: P; b: P; list: P[]; grid: number[][] }
const s: P = { x: 1 };
const row: number[] = [1, 2];
const c = structuredClone<Pair>({ a: s, b: s, list: [s, s], grid: [row, row] });
c.a.x = 2;
c.grid[0]!.push(3);
console.log(c.b.x, c.list[0]!.x, c.a === c.b, c.list[0] === c.list[1], c.a === c.list[0], c.a !== s, JSON.stringify(c.grid), s.x, row.length);
