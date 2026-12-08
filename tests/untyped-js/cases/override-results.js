// Methods that override with another kind of result.
const log = []; const t = (n, f) => { let r; try { r = f(); } catch (e) { r = "THREW " + e.message; } log.push(n + " " + (r instanceof Promise ? "promise" : JSON.stringify(r))); };
class A { none() { return null; } undef() {} num() { return 1; } str() { return "a"; } flag() { return false; } list() { return []; } get got() { return null; } self() { return this; } nothing() { return undefined; } arr() { return [1]; } rec() { return { a: 1 }; } abs() { throw new Error("abstract"); } }
class B extends A { none() { return { x: 1 }; } undef() { return 5; } num() { return "one"; } str() { return null; } flag() { return "yes"; } list() { return ["x"]; } get got() { return 7; } self() { return 1; } nothing() { return [1, 2]; } arr() { return ["q"]; } rec() { return { b: 2 }; } abs() { return 3; } }
class C extends B { none() { return super.none().x + 1; } num() { return 2; } rec() { return { ...super.rec(), c: 3 }; } }
for (const o of [new A(), new B(), new C()]) {
  t("none", () => o.none()); t("undef", () => o.undef() ?? "undefined"); t("num", () => o.num()); t("str", () => o.str()); t("flag", () => o.flag()); t("list", () => o.list()); t("got", () => o.got); t("self", () => typeof o.self()); t("nothing", () => o.nothing() ?? "undefined"); t("arr", () => o.arr()); t("rec", () => o.rec()); t("abs", () => o.abs());
}
console.log(log.join("\n"));
