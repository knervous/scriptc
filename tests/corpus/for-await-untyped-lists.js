// `for await` over a sync iterable awaits each value (CreateAsyncFromSyncIterator), whatever the list holds: promises,
// plain values, and holes (undefined, awaited as such). In this profile a literal with holes lowers to an untyped list
// (lower-exprs.ts lowerArrayLiteral), whose loop (lower-stmts.ts lowerForOfDyn) awaits each value as the typed list's
// does, with the same microtask turns, a rejection and a break included: the log interleaves the loops with a chain of
// reactions as Node does. (tests/untyped-js/cases/for-await-untyped-values.js is this program under native any, with a generator too.)
const log = [];
Promise.resolve().then(() => log.push("m1")).then(() => log.push("m2")).then(() => log.push("m3")).then(() => log.push("m4"))
  .then(() => log.push("m5")).then(() => log.push("m6"));

async function main() {
  const mixed = [Promise.resolve(1), , 3, Promise.resolve(4), undefined];
  for await (const v of mixed) log.push("v" + v);
  log.push("mixed done");
  try {
    for await (const v of [Promise.reject(new Error("boom")), , 2]) log.push("never " + v);
  } catch (e) {
    log.push("caught " + e.message);
  }
  for await (const v of [Promise.resolve("first"), , "third"]) { log.push("b " + v); break; }
  log.push("end");
}
main().then(() => console.log(log.join("\n")));
