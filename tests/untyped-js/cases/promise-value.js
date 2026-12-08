// @ts-nocheck
// A library that keeps the Promise constructor it was given, or the global one, and makes its promises with it.
class Service {
  constructor(options) { this.promise = options.maker || Promise; }
  go(x) { return this.promise.resolve(x); }
  all(xs) { return this.promise.all(xs); }
  bad(x) { return this.promise.reject(x); }
}
const s = new Service({}), outer = { service: s };
console.log(typeof s.promise, s.promise === Promise, s.promise.name);
const run = async () => {
  console.log("resolve", await outer.service.promise.resolve(4), await s.go("a"), await s.go(s.go("inner")));
  console.log("all", await s.all([1, s.go(2), Promise.resolve("c")]), await s.promise.race([s.go("first"), new Promise(() => {})]));
  console.log("reject", await s.bad(new Error("no")).catch((e) => e.message));
  console.log("settled", JSON.stringify(await s.promise.allSettled([s.go(1), s.bad("x")])));
};
run();
