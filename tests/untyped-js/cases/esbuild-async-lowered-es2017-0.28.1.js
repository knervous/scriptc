// @ts-nocheck
// esbuild 0.28.1 (format esm, platform node, target es2017) from tests/untyped-js/esbuild-helpers/sources; written by gen.mjs.
var __knownSymbol = (name, symbol) => (symbol = Symbol[name]) ? symbol : /* @__PURE__ */ Symbol.for("Symbol." + name);
var __await = function(promise, isYieldStar) {
  this[0] = promise;
  this[1] = isYieldStar;
};
var __asyncGenerator = (__this, __arguments, generator) => {
  var resume = (k, v, yes, no) => {
    try {
      var x = generator[k](v), isAwait = (v = x.value) instanceof __await, done = x.done;
      Promise.resolve(isAwait ? v[0] : v).then((y) => isAwait ? resume(k === "return" ? k : "next", v[1] ? { done: y.done, value: y.value } : y, yes, no) : yes({ value: y, done })).catch((e) => resume("throw", e, yes, no));
    } catch (e) {
      no(e);
    }
  }, method = (k, call, wait2, clear) => it[k] = (x) => (call = new Promise((yes, no, run) => (run = () => resume(k, x, yes, no), q ? q.then(run) : run())), clear = () => q === wait2 && (q = 0), q = wait2 = call.then(clear, clear), call), q, it = {};
  return generator = generator.apply(__this, __arguments), it[__knownSymbol("asyncIterator")] = () => it, method("next"), method("throw"), method("return"), it;
};
var __forAwait = (obj, it, method) => (it = obj[__knownSymbol("asyncIterator")]) ? it.call(obj) : (obj = obj[__knownSymbol("iterator")](), it = {}, method = (key, fn) => (fn = obj[key]) && (it[key] = (arg) => new Promise((yes, no, done) => (arg = fn.call(obj, arg), done = arg.done, Promise.resolve(arg.value).then((value) => yes({ value, done }), no)))), method("next"), method("return"), it);
const wait = (ms, v) => new Promise((done) => setTimeout(() => done(v), ms));
class Loader {
  constructor() {
    this.base = 10;
  }
  async load(n) {
    const a = await wait(1, n);
    return this.base + a;
  }
  static async all(...ns) {
    const l = new Loader();
    return Promise.all(ns.map((n) => l.load(n)));
  }
}
function gen(n) {
  return __asyncGenerator(this, null, function* () {
    for (let i = 0; i < n; i++) yield yield new __await(wait(1, i));
  });
}
const arrow = async (x) => {
  try {
    await Promise.reject(new Error("no " + x));
  } catch (e) {
    return e.message;
  } finally {
    console.log("finally", x);
  }
};
(async () => {
  console.log(await new Loader().load(5), (await Loader.all(1, 2, 3)).join());
  const got = [];
  try {
    for (var iter = __forAwait(gen(3)), more, temp, error; more = !(temp = await iter.next()).done; more = false) {
      const v = temp.value;
      got.push(v);
    }
  } catch (temp) {
    error = [temp];
  } finally {
    try {
      more && (temp = iter.return) && await temp.call(iter);
    } finally {
      if (error)
        throw error[0];
    }
  }
  console.log(got.join());
  console.log(await arrow("way"));
  const it = gen(2);
  console.log(JSON.stringify(await it.next()), JSON.stringify(await it.return(9)));
  const sup = new class extends Loader {
    async load(n) {
      return await super.load(n) * 2;
    }
  }();
  console.log(await sup.load(1));
})();
