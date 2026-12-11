// Guarded paths from a project-gen run (docs/profile-pipeline.md, guarded fast paths): pgo/js-pgo-ctor-guards is the
// run of pgo/js-pgo-ctor-guards.train.mjs (make-fixture-run.mjs), which saw only Cell objects at the helper's accesses
// and int tags in Cell's constructor. So Cell is a struct (its constructor reads `this` through a local), `tag` is an
// i32 field, and each access tests for a Cell first. Here other receivers reach the same accesses: another constructor
// with the same keys, plain objects with the same keys, and Cells after conversions (a non-int tag, a deleted field, a
// field added after construction). Every guard that misses must answer as JavaScript does.
// @options: {"profile": "pgo/js-pgo-ctor-guards"}
// @native-only: the run's guards are browser native WasmGC
// @hits(native,native-any): ^\$ctor\.hit\.read$
// @hits(native,native-any): ^\$ctor\.hit\.i32$
// @hits(native-any): ^\$ctor\.demote$
import { Cell, Other, chain, walk, retag, make } from "./js-pgo-ctor-guards-helper.js";
const show = (x: any): string => JSON.stringify(x) + " " + Object.keys(x).join(",");
// The guard taken: Cells only, as in the run.
const cells: any = chain(7, 4, Cell);
console.log("cells", walk(cells), walk(cells));
// Missed: another constructor with the same keys, then plain objects with them.
const others: any = chain(5, 4, Other);
console.log("other", walk(others));
const plain: any = { tag: 5, key: "p", next: { tag: 6, key: "q", next: null, child: null, flags: 2 }, child: null, flags: 0 };
console.log("plain", walk(plain));
// Mixed: a Cell list whose tail is another constructor's, then a plain object's.
const mixed: any = chain(3, 4, Cell);
mixed.next.next.next = chain(2, 5, Other);
mixed.next.next.next.next.next = plain;
console.log("mixed", walk(mixed));
// An i32 field given what it cannot hold: a double, a string, undefined, -0. Each Cell converts; reads stay right.
const d: any = chain(3, 4, Cell), s: any = chain(3, 4, Cell), u: any = chain(3, 4, Cell), z: any = chain(2, 4, Cell);
console.log("retag", retag(d, 1.5), retag(s.next, "s"), retag(u.next.next, undefined), Object.is(retag(z, -0), -0));
console.log("double", walk(d), show(d));
console.log("string", walk(s), show(s.next));
console.log("undefined", walk(u), show(u.next.next));
console.log("cells after", walk(cells), retag(cells, 9), walk(cells));
// A field deleted, and one added after construction.
const del: any = chain(3, 4, Cell);
delete del.next.flags;
console.log("deleted", walk(del), show(del.next), "flags" in del.next);
const add: any = chain(3, 4, Cell);
add.extra = 1;
add.next.tag = 5;
console.log("added", walk(add), show(add));
console.log("made", make(1, "x").tag, walk(make(5, "m")), show(make(2, "y")));
