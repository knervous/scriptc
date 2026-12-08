// Builtin constructors read as values from untyped JavaScript (lib/ctor-globals.js): AggregateError and TypeError
// called without `new`, Map, Set and two error constructors picked from a record and constructed with `new`, and
// instanceof against each.
import { aggregate, isOf, pick, plainError } from "./lib/ctor-globals.js";

const agg: any = aggregate([new Error("a"), new TypeError("b")]);
console.log(agg.name, agg.message, agg.errors.length, agg.errors[1].name, isOf(agg));
const t: any = plainError("plain");
console.log(t.name, t.message, isOf(t));
const M: any = pick("Map");
const m: any = new M([["k", 1]]);
console.log(m.get("k"), m.size, isOf(m));
const S: any = pick("Set");
const s: any = new S([1, 2, 2]);
console.log(s.size, s.has(2), isOf(s));
console.log(isOf(Promise.resolve(1)), "|", isOf({}), "|", typeof pick("Promise"), typeof pick("WeakSet"));
const R: any = pick("RangeError");
const r: any = new R("range", { cause: "why" });
console.log(r.name, r.message, r.cause, isOf(r));
const A: any = pick("AggregateError");
const a: any = new A(new Set([1, 2]), "from a set");
console.log(a.name, a.message, a.errors.join(","), isOf(a));
