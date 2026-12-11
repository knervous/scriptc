// Async functions, methods and arrows, an async generator read by for await, a generator's return, and super in an
// async method.
const wait = (ms, v) => new Promise((done) => setTimeout(() => done(v), ms));
class Loader {
  constructor() { this.base = 10; }
  async load(n) { const a = await wait(1, n); return this.base + a; }
  static async all(...ns) { const l = new Loader(); return Promise.all(ns.map((n) => l.load(n))); }
}
async function* gen(n) { for (let i = 0; i < n; i++) yield await wait(1, i); }
const arrow = async (x) => { try { await Promise.reject(new Error("no " + x)); } catch (e) { return e.message; } finally { console.log("finally", x); } };
(async () => {
  console.log(await new Loader().load(5), (await Loader.all(1, 2, 3)).join());
  const got = [];
  for await (const v of gen(3)) got.push(v);
  console.log(got.join());
  console.log(await arrow("way"));
  const it = gen(2);
  console.log(JSON.stringify(await it.next()), JSON.stringify(await it.return(9)));
  const sup = new (class extends Loader { async load(n) { return (await super.load(n)) * 2; } })();
  console.log(await sup.load(1));
})();
