// Async methods that override, and are overridden.
const log = []; const say = (...a) => log.push(a.join(" "));
class Base { constructor(n) { this.n = n; } async run(x) { say("base", this.n, x); return x + 1; } act(x) { return Promise.resolve("act" + x); } async init() { throw new Error("init " + this.n); } async none() {} }
class Mid extends Base { async run(x, y = 2) { const r = await super.run(x * y); say("mid", r); return r; } async act(x) { await null; return (await super.act(x)) + "!"; } }
class Leaf extends Mid { run(x) { say("leaf"); return super.run(x, 3); } async init() { try { await super.init(); } catch (e) { say("caught", e.message); return "ok"; } } }
async function main() {
  for (const o of [new Base("b"), new Mid("m"), new Leaf("l")]) { say(await o.run(4)); say(await o.act(1), o.act(1) instanceof Promise); say(await o.init().catch((e) => "rejected " + e.message)); say(await o.none()); }
}
main().then(() => console.log(log.join("\n")), (e) => console.log(log.join("\n"), "FAILED", e && e.message));
