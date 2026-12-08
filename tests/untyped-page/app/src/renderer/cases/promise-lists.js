// @ts-nocheck
// Promise.all and the others over an untyped list: the answer is a list of the program's own, with the values themselves.
const id = (v) => v;
const s = (name, f) => { try { console.log(name, JSON.stringify(f())); } catch (e) { console.log(name, "threw", String(e)); } };
(async () => {
  const r = await Promise.all(id([1, 2]).map(async (x) => ({ actions: [x] })));
  s("1", () => Array.isArray(r) + " " + r.length);
  s("2", () => { const m = r.map((x) => x.actions); return m.length; });
  s("3", () => { const m = r.map((x) => x.actions); return m.flat(); });
  s("4", () => r.flat());
  s("5", () => id(r).map((x) => x.actions).flat());
  s("6", () => id(r).flat().length);
  s("7", () => r.map((x) => x.actions).concat([1]).length);
  s("8", () => r.map((x) => x.actions).flatMap((x) => x));
  s("9", () => r.map((x) => x.actions).reverse().length);
  s("10", () => r.map((x) => 1).flat().length);
  s("11", () => r.map((x) => x.actions).at(0));
  s("12", () => r.map((x) => x.actions).toSorted().length);
  const q = await Promise.all(id([id(1)])); s("13", () => q.flat());
  s("14", () => { const z = [id(1)]; return z.flat(); });
  s("15", () => { const z = [id([1])]; return z.map((x) => x).flat(); });
})();
(async () => {
  const wait = (v) => new Promise((r) => setTimeout(() => r(v), 1));
  const list = id([wait(1), 2, wait({ a: 1 })]);
  s("all", () => list.length);
  const a = await Promise.all(list); s("all", () => [a, a.flat().length]);
  const o = { a: 1 }; const [p] = await Promise.all(id([Promise.resolve(o)])); s("same object", () => p === o);
  try { const b = await Promise.allSettled(id([wait(1), Promise.reject(new Error("no"))])); s("settled", () => b.map((x) => x.status + (x.value ?? x.reason.message)).flat()); } catch (e) { console.log("settled threw", String(e)); }
  try { console.log("race", await Promise.race(id([wait(1), new Promise(() => {})]))); } catch (e) { console.log("race threw", String(e)); }
  try { console.log("any", await Promise.any(id([Promise.reject(1), wait(4)]))); } catch (e) { console.log("any threw", String(e)); }
  try { await Promise.all(id([wait(1), Promise.reject(new TypeError("bad"))])); } catch (e) { console.log("all threw", String(e), e instanceof TypeError); }
  try { await Promise.all(id(5)); } catch (e) { console.log("all of 5", e instanceof TypeError); }
  const page = await Promise.all(id([new Blob(["hi"]).text(), new Blob(["you"]).arrayBuffer()])); s("page promises", () => [page[0], page[1].byteLength]);
  const voids = await Promise.all(id([1, 2]).map(async () => {})); s("voids", () => voids.length + typeof voids[0]);
})();
