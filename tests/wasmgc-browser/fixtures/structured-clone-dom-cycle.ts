// @world: dom-only
// structuredClone of a cyclic value in a browser project: the copy keeps the cycle (and shared references) inside
// itself and shares nothing with the original.
interface Node2 { name: string; next: Node2 | null; peer: Node2 | null }
const a: Node2 = { name: "a", next: null, peer: null };
const b: Node2 = { name: "b", next: a, peer: null };
a.next = b; a.peer = b; b.peer = b;
const c = structuredClone(a);
console.log(c !== a, c.next!.next === c, c.peer === c.next, c.next!.peer === c.next, c.next !== b, c.next!.name);
