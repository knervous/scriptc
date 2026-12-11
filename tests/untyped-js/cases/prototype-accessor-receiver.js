// @ts-nocheck
// An accessor a decorator helper defines on a class's prototype after the class runs with the instance as `this` when
// untyped code writes it by name or reads it by a symbol, as @dnd-kit/abstract's DragOperation does: esbuild lowers a
// `@reactive accessor modifiers` field to a WeakMap its constructor keys with the instance (__privateAdd), and the
// accessor's setter reads that WeakMap back (__privateGet), so a setter run on another object fails its brand check.
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __typeError = (msg) => {
  throw TypeError(msg);
};
var __decoratorStart = (base) => [, , , Object.create(null)];
var __decoratorStrings = ["class", "method", "getter", "setter", "accessor", "field", "value", "get", "set"];
var __expectFn = (fn) => fn !== void 0 && typeof fn !== "function" ? __typeError("Function expected") : fn;
var __decoratorContext = (kind, name, done, metadata, fns) => ({ kind: __decoratorStrings[kind], name, metadata, addInitializer: (fn) => done._ ? __typeError("Already initialized") : fns.push(__expectFn(fn || null)) });
var __runInitializers = (array, flags, self, value) => {
  for (var i = 0, fns = array[flags >> 1], n = fns && fns.length; i < n; i++) flags & 1 ? fns[i].call(self) : value = fns[i].call(self, value);
  return value;
};
var __decorateElement = (array, flags, name, decorators, target, extra) => {
  var fn, it, done, ctx, k = flags & 7, s = !!(flags & 8), p = !!(flags & 16);
  var j = k > 3 ? array.length + 1 : k ? s ? 1 : 2 : 0, key = __decoratorStrings[k + 5];
  var initializers = k > 3 && (array[j - 1] = []), extraInitializers = array[j] || (array[j] = []);
  var desc = k && (!p && !s && (target = target.prototype), k < 5 && (k > 3 || !p) && __getOwnPropDesc(k < 4 ? target : { get [name]() {
    return __privateGet(this, extra);
  }, set [name](x) {
    return __privateSet(this, extra, x);
  } }, name));
  for (var i = decorators.length - 1; i >= 0; i--) {
    ctx = __decoratorContext(k, name, done = {}, array[3], extraInitializers);
    it = (0, decorators[i])(k ? k < 4 ? desc[key] : k > 4 ? void 0 : { get: desc.get, set: desc.set } : target, ctx), done._ = 1;
    if (k ^ 4 || it === void 0) __expectFn(it) && (k > 4 ? initializers.unshift(it) : k ? desc[key] = it : target = it);
    else if (typeof it !== "object" || it === null) __typeError("Object expected");
    else __expectFn(fn = it.get) && (desc.get = fn), __expectFn(fn = it.set) && (desc.set = fn), __expectFn(fn = it.init) && initializers.unshift(fn);
  }
  return desc && __defProp(target, name, desc), target;
};
var __accessCheck = (obj, member, msg) => member.has(obj) || __typeError("Cannot " + msg);
var __privateGet = (obj, member, getter) => (__accessCheck(obj, member, "read from private field"), getter ? getter.call(obj) : member.get(obj));
var __privateAdd = (obj, member, value) => member.has(obj) ? __typeError("Cannot add the same private member more than once") : member instanceof WeakSet ? member.add(obj) : member.set(obj, value);
var __privateSet = (obj, member, value, setter) => (__accessCheck(obj, member, "write to private field"), setter ? setter.call(obj, value) : member.set(obj, value), value);

// @dnd-kit/state's `reactive`, with a plain cell standing for its signal.
const log = [];
function reactive({ get }, _context) {
  return {
    init(value) { return { value, peek() { return this.value; } }; },
    get() { return get.call(this).value; },
    set(next) {
      const current = get.call(this);
      if (current.peek() === next) return;
      log.push(String(next));
      current.value = next;
    },
  };
}

var _modifiers_dec, _values_dec, _init, _modifiers, _values;
_modifiers_dec = [reactive], _values_dec = [reactive];
var Operation = class {
  constructor(manager) {
    __runInitializers(_init, 5, this);
    this.status = "idle";
    __privateAdd(this, _modifiers, __runInitializers(_init, 8, this, [])), __runInitializers(_init, 11, this);
    // `values` is also an Array.prototype method's name.
    __privateAdd(this, _values, __runInitializers(_init, 12, this, [])), __runInitializers(_init, 15, this);
    this.position = { x: 0, y: 0 };
    this.manager = manager;
  }
};
_init = __decoratorStart(null);
_modifiers = new WeakMap();
_values = new WeakMap();
__decorateElement(_init, 4, "modifiers", _modifiers_dec, Operation, _modifiers);
__decorateElement(_init, 4, "values", _values_dec, Operation, _values);

// The manager stores the operation and writes its accessors from an arrow, now and in a microtask.
var Manager = class {
  constructor() {
    this.operation = new Operation(this);
    const sync = () => {
      this.operation.modifiers = ["snap"];
      this.operation.values = [1, 2];
    };
    sync();
    queueMicrotask(() => {
      this.operation.modifiers = ["snap", "axis"];
      console.log("microtask", this.operation.modifiers.join(), this.operation.values.join());
    });
  }
};
const manager = new Manager();
console.log(manager.operation.modifiers.join(), manager.operation.values.join(), Object.keys(manager.operation).join());

// The same through an accessor defineProperty puts on the prototype, read by a symbol and written through a holder.
const brand = new WeakMap();
const who = (self) => brand.has(self) ? "instance" : "another object";
class Shape {
  constructor() { brand.set(this, 0); this.kind = "box"; }
}
const tag = Symbol("tag");
Object.defineProperty(Shape.prototype, "size", {
  get() { return who(this) + " " + brand.get(this); },
  set(v) { if (brand.has(this)) brand.set(this, v); else log.push("size set on " + who(this)); },
  configurable: true,
});
Object.defineProperty(Shape.prototype, tag, { get() { return who(this); }, configurable: true });
const holder = { shape: new Shape() };
holder.shape.size = 4;
const read = (o, k) => o[k];
console.log(holder.shape.size, read(holder.shape, "size"), read(holder.shape, tag), read(holder.shape, "kind"));
Promise.resolve().then(() => {
  holder.shape.size = 9;
  console.log("then", holder.shape.size, log.join(" "));
});
