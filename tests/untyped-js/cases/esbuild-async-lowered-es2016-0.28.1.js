// @ts-nocheck
// esbuild 0.28.1 (format esm, platform node, target es2016) from tests/untyped-js/esbuild-helpers/sources; written by gen.mjs.
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __reflectGet = Reflect.get;
var __knownSymbol = (name, symbol) => (symbol = Symbol[name]) ? symbol : /* @__PURE__ */ Symbol.for("Symbol." + name);
var __commonJS = (cb, mod) => function __require() {
  try {
    return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
  } catch (e) {
    throw mod = 0, e;
  }
};
var __superGet = (cls, obj, key) => __reflectGet(__getProtoOf(cls), key, obj);
var __async = (__this, __arguments, generator) => {
  return new Promise((resolve, reject) => {
    var fulfilled = (value) => {
      try {
        step(generator.next(value));
      } catch (e) {
        reject(e);
      }
    };
    var rejected = (value) => {
      try {
        step(generator.throw(value));
      } catch (e) {
        reject(e);
      }
    };
    var step = (x) => x.done ? resolve(x.value) : Promise.resolve(x.value).then(fulfilled, rejected);
    step((generator = generator.apply(__this, __arguments)).next());
  });
};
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
  }, method = (k, call, wait, clear) => it[k] = (x) => (call = new Promise((yes, no, run) => (run = () => resume(k, x, yes, no), q ? q.then(run) : run())), clear = () => q === wait && (q = 0), q = wait = call.then(clear, clear), call), q, it = {};
  return generator = generator.apply(__this, __arguments), it[__knownSymbol("asyncIterator")] = () => it, method("next"), method("throw"), method("return"), it;
};
var __forAwait = (obj, it, method) => (it = obj[__knownSymbol("asyncIterator")]) ? it.call(obj) : (obj = obj[__knownSymbol("iterator")](), it = {}, method = (key, fn) => (fn = obj[key]) && (it[key] = (arg) => new Promise((yes, no, done) => (arg = fn.call(obj, arg), done = arg.done, Promise.resolve(arg.value).then((value) => yes({ value, done }), no)))), method("next"), method("return"), it);
var require_async_lowered = __commonJS({
  "tests/untyped-js/esbuild-helpers/sources/async-lowered.js"(exports) {
    const wait = (ms, v) => new Promise((done) => setTimeout(() => done(v), ms));
    class Loader {
      constructor() {
        this.base = 10;
      }
      load(n) {
        return __async(this, null, function* () {
          const a = yield wait(1, n);
          return this.base + a;
        });
      }
      static all(...ns) {
        return __async(this, null, function* () {
          const l = new Loader();
          return Promise.all(ns.map((n) => l.load(n)));
        });
      }
    }
    function gen(n) {
      return __asyncGenerator(this, null, function* () {
        for (let i = 0; i < n; i++) yield yield new __await(wait(1, i));
      });
    }
    const arrow = (x) => __async(null, null, function* () {
      try {
        yield Promise.reject(new Error("no " + x));
      } catch (e) {
        return e.message;
      } finally {
        console.log("finally", x);
      }
    });
    (() => __async(null, null, function* () {
      console.log(yield new Loader().load(5), (yield Loader.all(1, 2, 3)).join());
      const got = [];
      try {
        for (var iter = __forAwait(gen(3)), more, temp, error; more = !(temp = yield iter.next()).done; more = false) {
          const v = temp.value;
          got.push(v);
        }
      } catch (temp) {
        error = [temp];
      } finally {
        try {
          more && (temp = iter.return) && (yield temp.call(iter));
        } finally {
          if (error)
            throw error[0];
        }
      }
      console.log(got.join());
      console.log(yield arrow("way"));
      const it = gen(2);
      console.log(JSON.stringify(yield it.next()), JSON.stringify(yield it.return(9)));
      const sup = new class _this extends Loader {
        load(n) {
          return __async(this, null, function* () {
            return (yield __superGet(_this.prototype, this, "load").call(this, n)) * 2;
          });
        }
      }();
      console.log(yield sup.load(1));
    }))();
  }
});
export default require_async_lowered();
