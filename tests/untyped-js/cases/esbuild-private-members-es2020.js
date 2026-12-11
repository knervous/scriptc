// @ts-nocheck
// esbuild 0.27.0, 0.28.1 (format esm, platform node, target es2020) from tests/untyped-js/esbuild-helpers/sources; written by gen.mjs.
var __typeError = (msg) => {
  throw TypeError(msg);
};
var __accessCheck = (obj, member, msg) => member.has(obj) || __typeError("Cannot " + msg);
var __privateIn = (member, obj) => Object(obj) !== obj ? __typeError('Cannot use the "in" operator on this value') : member.has(obj);
var __privateGet = (obj, member, getter) => (__accessCheck(obj, member, "read from private field"), getter ? getter.call(obj) : member.get(obj));
var __privateAdd = (obj, member, value) => member.has(obj) ? __typeError("Cannot add the same private member more than once") : member instanceof WeakSet ? member.add(obj) : member.set(obj, value);
var __privateSet = (obj, member, value, setter) => (__accessCheck(obj, member, "write to private field"), setter ? setter.call(obj, value) : member.set(obj, value), value);
var __privateMethod = (obj, member, method) => (__accessCheck(obj, member, "access private method"), method);
var __privateWrapper = (obj, member, setter, getter) => ({
  set _(value) {
    __privateSet(obj, member, value, setter);
  },
  get _() {
    return __privateGet(obj, member, getter);
  }
});
var _n, _made, _step, _Counter_instances, doubled_get, doubled_set, bump_fn, _Counter_static, describe_fn, _own;
const _Counter = class _Counter {
  constructor(step) {
    __privateAdd(this, _Counter_instances);
    __privateAdd(this, _n, 0);
    __privateAdd(this, _step);
    __privateSet(this, _step, step);
    __privateWrapper(_Counter, _made)._++;
  }
  tick() {
    var _a;
    return __privateMethod(_a = __privateMethod(this, _Counter_instances, bump_fn).call(this), _Counter_instances, bump_fn).call(_a);
  }
  reset() {
    __privateSet(this, _Counter_instances, 8, doubled_set);
    __privateWrapper(this, _n)._++;
    [__privateWrapper(this, _step)._] = [3];
    ({ v: __privateWrapper(this, _n)._ } = { v: __privateGet(this, _n) + 1 });
    return this;
  }
  static is(o) {
    return __privateIn(_n, o);
  }
  static made() {
    return __privateGet(_Counter, _made);
  }
  show() {
    var _a;
    return __privateMethod(_a = _Counter, _Counter_static, describe_fn).call(_a, this);
  }
};
_n = new WeakMap();
_made = new WeakMap();
_step = new WeakMap();
_Counter_instances = new WeakSet();
doubled_get = function() {
  return __privateGet(this, _n) * 2;
};
doubled_set = function(v) {
  __privateSet(this, _n, v / 2);
};
bump_fn = function() {
  __privateSet(this, _n, __privateGet(this, _n) + __privateGet(this, _step));
  return this;
};
_Counter_static = new WeakSet();
describe_fn = function(c2) {
  return `n=${__privateGet(c2, _n)} doubled=${__privateGet(c2, _Counter_instances, doubled_get)}`;
};
__privateAdd(_Counter, _Counter_static);
__privateAdd(_Counter, _made, 0);
let Counter = _Counter;
class Sub extends Counter {
  constructor() {
    super(...arguments);
    __privateAdd(this, _own, "sub");
  }
  own() {
    return __privateGet(this, _own);
  }
}
_own = new WeakMap();
const c = new Counter(2).tick();
console.log(c.show(), c.reset().show(), Counter.is(c), Counter.is({}), Counter.made());
const s = new Sub(5).tick();
console.log(s.show(), s.own(), Counter.is(s), Counter.made());
try {
  Counter.prototype.show.call({});
} catch (e) {
  console.log(e.constructor.name, e.message);
}
