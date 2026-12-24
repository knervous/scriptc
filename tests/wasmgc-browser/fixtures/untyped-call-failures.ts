// @native-any-only: closures with rest parameters and class values called through untyped code
// A call of an untyped value holds the call of a compiled function at its site; a page function, and anything that is no function,
// go to one shared function per argument count (SCRIPTC_WASMGC_NO_SHARED_CALL_FAILURES=1: at every site). The arguments are evaluated once and
// first, `this` and every argument arrive, and a value that cannot be called is V8's TypeError naming the call.
const page: any = globalThis;
const attempt = (run: () => unknown): string => { try { return String(run()); } catch (e) { return `${(e as Error).name}: ${(e as Error).message}`; } };
let made = 0;
const arg = (v: unknown): unknown => { made++; return v; };

const values: any = { nothing: undefined, none: null, num: 5, text: "t", list: [1], obj: { a: 1 }, yes: true };
console.log(attempt(() => values.nothing()));
console.log(attempt(() => values.none(arg(1))));
console.log(attempt(() => values.num(arg(1), arg(2))));
console.log(attempt(() => values.text(arg(1), arg(2), arg(3))));
console.log(attempt(() => values.list(arg(1), arg(2), arg(3), arg(4))));
console.log(attempt(() => values.obj(arg(1), arg(2), arg(3), arg(4), arg(5))));
console.log(attempt(() => { const yes: any = values.yes; return yes(); }), made);

/* Compiled functions: every argument count, a function that reads more or fewer than it is given. */
const fns: any = {
  zero: () => "zero",
  sum: (a: number, b = 10, c?: number) => a + b + (c ?? 100),
  rest: (...all: unknown[]) => all.length + ":" + all.join(),
  first: (a: unknown) => `first/${String(a)}`,
};
console.log(fns.zero(), fns.zero(1, 2), fns.sum(1), fns.sum(1, 2), fns.sum(1, 2, 3), fns.sum(1, 2, 3, 4, 5));
console.log(fns.rest(), fns.rest(1), fns.rest(1, 2, 3, 4), fns.rest(1, 2, 3, 4, 5, 6), fns.first("x"), fns.first());

/* Page functions, called with a compiled object as `this` and arguments. */
const host: any = page.eval("({ tag: 'host', join() { return this.tag + ':' + [...arguments].map(String).join(); }, count() { return arguments.length; }, fail() { throw new RangeError('from the page'); } })");
console.log(host.join(), host.join(1), host.join(1, "b", null, undefined, true, 6), host.count(1, 2, 3, 4, 5));
const loose: any = host.count;
console.log(loose(), loose(1, 2), attempt(() => host.fail()), attempt(() => host.missing(1)));
class Thing { v = 1; }
const cls: any = Thing;
console.log(attempt(() => cls()), new cls().v);
export {};
