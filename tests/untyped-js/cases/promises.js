// Promises, thenables and async iteration in untyped code.
const log = []; const say = (...a) => log.push(a.join(" "));
class Cancelable { constructor(p) { this.p = p; } cancel() { say("cancel"); } then(a, b) { return this.p.then(a, b); } catch(b) { return this.then(undefined, b); } finally(f) { return this.p.finally(f); } }
const mk = (p) => new (class { cancel() {} then(a, b) { return p.then(a, b); } catch(b) { return this.then(void 0, b); } finally(f) { return p.finally(f); } })();
async function* gen() { yield 1; yield 2; }
class Src { constructor(l) { this.l = l; } [Symbol.asyncIterator]() { let i = 0; const l = this.l; return { next: async () => i < l.length ? { done: false, value: l[i++] } : { done: true, value: undefined }, return: async () => { say("closed"); return { done: true, value: undefined }; } }; } }
async function ret(x) { return x; }
async function main() {
  say("plain", await ret(5)); say("thenable", await new Cancelable(Promise.resolve(7))); say("anon", await mk(Promise.resolve(8))); say("obj", await { then(f) { f(9); } });
  say("returned", await ret(new Cancelable(Promise.resolve(10)))); say("then-returned", await Promise.resolve(1).then(() => mk(Promise.resolve(11))));
  say("resolve", await Promise.resolve(new Cancelable(Promise.resolve(12)))); say("executor", await new Promise((r) => r(mk(Promise.resolve(13))))); say("executor promise", await new Promise((r) => r(Promise.resolve(14))));
  say("all", (await Promise.all([new Cancelable(Promise.resolve(1)), Promise.resolve(2), 3])).join()); say("race", await Promise.race([new Promise(() => {}), mk(Promise.resolve(15))]));
  const ps = [Promise.resolve(1), Promise.reject(new Error("x"))]; say("settled", (await Promise.allSettled(ps)).map((r) => r.status).join());
  try { await new Cancelable(Promise.reject(new Error("bad"))); } catch (e) { say("caught", e.message); }
  await Promise.resolve(3).then(void 0, (e) => say("no", e)); say("undef handler", await Promise.resolve(4).then(undefined, () => 0)); say("rejected handler", await Promise.reject(new Error("r")).then(void 0, (e) => e.message));
  let s = 0; for await (const x of gen()) s += x; say("gen", s);
  for await (const x of new Src([1, 2, 3])) { if (x === 2) continue; s += x; } say("src", s); for await (const x of new Src([1, 2, 3])) { if (x === 2) break; s += x; } say("broke", s);
  const it = new Src(["a"]); for await (const v of it) say("v", v); for await (const v of [Promise.resolve(1), 2]) say("arr", v);
  const c = new Cancelable(Promise.resolve(1)); c.cancel(); c.finally(() => say("finally")); const p = new Promise((res) => setTimeout(() => res("t"), 5)); say(await p);
  const m = new Map(); m.set("p", p); say(m.get("p") === p, p instanceof Promise, typeof p.then);
}
main().then(() => { console.log(log.join("\n")); }, (e) => { console.log(log.join("\n")); console.log("FAILED", e && e.message); });
