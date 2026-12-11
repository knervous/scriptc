// Guarded paths from a project-gen run on class instances (docs/profile-pipeline.md, guarded fast paths):
// pgo/js-pgo-class-guards is the run of pgo/js-pgo-class-guards.train.mjs (make-fixture-run.mjs), which saw only Leaf
// objects at describe's and bump's reads, writes and calls, and Leaf or Branch at weigh's. Each such access tests for
// those classes first and calls the class's own arm. Here other receivers reach the same accesses: a sibling class
// with its own getter and method, an unrelated class with the same members, the base class, and a plain object. Every
// guard that misses must answer as JavaScript does.
// @options: {"profile": "pgo/js-pgo-class-guards"}
// @native-any-only: the run's guards are browser native WasmGC, and untyped method calls on class instances need native any
import { Base, Leaf, Branch, Lookalike, describe, bump, weigh } from "./js-pgo-class-guards-helper.js";
const a: any = new Leaf(1, 4), b: any = new Branch(2, [a]), c: any = new Lookalike(3), base: any = new Base(4);
const plain: any = { id: 5, version: 1, weight: 7, label: "plain", kind: () => "plain" };
console.log("taken", describe(a), bump(a, 2), describe(a));
for (const x of [b, c, base, plain]) console.log("missed", describe(x), bump(x, 3), describe(x));
console.log("weigh", weigh([a, b, c, plain]), weigh([new Leaf(8, 1), new Branch(9, [])]), weigh([plain, c]));
