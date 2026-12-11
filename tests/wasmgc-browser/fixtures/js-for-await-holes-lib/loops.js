// `for await` over JavaScript lists with holes, promises and plain values: each value is awaited (a hole's undefined
// too), and the loop's microtask turns interleave with a chain of reactions as Node's do.
export async function loops() {
  const log = [];
  Promise.resolve().then(() => log.push("m1")).then(() => log.push("m2")).then(() => log.push("m3")).then(() => log.push("m4"))
    .then(() => log.push("m5")).then(() => log.push("m6"));
  const mixed = [Promise.resolve(1), , 3, Promise.resolve(4), undefined];
  for await (const v of mixed) log.push("v" + v);
  try {
    for await (const v of [Promise.reject(new Error("boom")), , 2]) log.push("never " + v);
  } catch (e) {
    log.push("caught " + e.message);
  }
  for await (const v of [Promise.resolve("first"), , "third"]) { log.push("b " + v); break; }
  return log.join(" ");
}
