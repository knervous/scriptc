// Untyped: not extensible, writes and deletes refused with a TypeError (module code is strict)
export async function probe() {
  const m = await import("./dyn-namespace-lib/dep.js");
  const out = ["extensible " + Object.isExtensible(m), "sealed " + Object.isSealed(m)];
  const tries = [["write an export", () => { m.twice = 1; }], ["add a member", () => { m.extra = 1; }],
    // @ts-ignore: the checker refuses deleting a required member; JavaScript throws a TypeError at run time
    ["delete an export", () => { delete m.twice; }], ["write the tag", () => { m[Symbol.toStringTag] = "x"; }]];
  for (let i = 0; i < tries.length; i++) {
    const what = tries[i][0], act = tries[i][1];
    try { act(); out.push(what + ": no error"); } catch (e) { out.push(what + ": " + (e instanceof TypeError ? "TypeError" : "other")); }
  }
  // @ts-ignore: the checker refuses deleting a member the type does not have
  out.push("delete an absent member " + (delete m.absent), "twice still works " + m.twice(4), "extra " + ("extra" in m));
  return out;
}
