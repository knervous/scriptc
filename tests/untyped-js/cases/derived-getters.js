// @ts-nocheck
// @dnd-kit/state's `derived` decorator through esbuild's decorator helpers, as the bundle spells them: a getter replaced on
// its class's prototype by a memoized one (one computation per instance until what it reads changes), on a value-history
// class and a subclass bound by `var` whose own getters read the base's through `super`.
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __knownSymbol = (name, symbol) => (symbol = Symbol[name]) ? symbol : Symbol.for("Symbol." + name);
var __typeError = (msg) => {
  throw TypeError(msg);
};
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __decoratorStart = (base) => {
  var _a2;
  return [void 0, void 0, void 0, Object.create((_a2 = base == null ? void 0 : base[__knownSymbol("metadata")]) != null ? _a2 : null)];
};
var __decoratorStrings = ["class", "method", "getter", "setter", "accessor", "field", "value", "get", "set"];
var __expectFn = (fn) => fn !== void 0 && typeof fn !== "function" ? __typeError("Function expected") : fn;
var __decoratorContext = (kind, name, done, metadata, fns) => ({ kind: __decoratorStrings[kind], name, metadata, addInitializer: (fn) => done._ ? __typeError("Already initialized") : fns.push(__expectFn(fn || null)) });
var __decoratorMetadata = (array, target) => __defNormalProp(target, __knownSymbol("metadata"), array[3]);
var __runInitializers = (array, flags, self, value) => {
  for (var i = 0, fns = array[flags >> 1], n = fns && fns.length; i < n; i++) flags & 1 ? fns[i].call(self) : value = fns[i].call(self, value);
  return value;
};
var __decorateElement = (array, flags, name, decorators, target, extra) => {
  var fn, it, done, ctx, access, k = flags & 7, s = !!(flags & 8), p = !!(flags & 16);
  var j = k > 3 ? array.length + 1 : k ? s ? 1 : 2 : 0, key = __decoratorStrings[k + 5];
  var initializers = k > 3 && (array[j - 1] = []), extraInitializers = array[j] || (array[j] = []);
  var desc = k && (!p && !s && (target = target.prototype), k < 5 && (k > 3 || !p) && __getOwnPropDesc(target, name));
  for (var i = decorators.length - 1; i >= 0; i--) {
    ctx = __decoratorContext(k, name, done = {}, array[3], extraInitializers);
    if (k) {
      ctx.static = s, ctx.private = p, access = ctx.access = { has: (x) => name in x };
      if (k ^ 3) access.get = (x) => x[name];
      if (k > 2) access.set = (x, y) => x[name] = y;
    }
    it = (0, decorators[i])(k ? k < 4 ? desc[key] : k > 4 ? void 0 : { get: desc.get, set: desc.set } : target, ctx), done._ = 1;
    if (k ^ 4 || it === void 0) __expectFn(it) && (k > 4 ? initializers.unshift(it) : k ? desc[key] = it : target = it);
    else if (typeof it !== "object" || it === null) __typeError("Object expected");
    else __expectFn(fn = it.get) && (desc.get = fn), __expectFn(fn = it.set) && (desc.set = fn), __expectFn(fn = it.init) && initializers.unshift(fn);
  }
  return k || __decoratorMetadata(array, target), desc && __defProp(target, name, desc), target;
};

// @dnd-kit/state's decorators, with a version counter standing for its signals.
let computations = 0;
function derived(target, _context) {
  const map = new WeakMap();
  return function () {
    let entry = map.get(this);
    if (!entry || entry.version !== this.version) {
      computations++;
      entry = { version: this.version, value: target.call(this) };
      map.set(this, entry);
    }
    return entry.value;
  };
}
function enumerable(enumerable2 = true) {
  return function (_value, context) {
    context.addInitializer(function () {
      const host = Object.getPrototypeOf(this);
      const descriptor = Object.getOwnPropertyDescriptor(host, context.name);
      if (descriptor) Object.defineProperty(host, context.name, { ...descriptor, enumerable: enumerable2 });
    });
  };
}

var _current_dec, _init;
_current_dec = [enumerable()];
var ValueHistory = class {
  constructor(defaultValue) {
    this.defaultValue = defaultValue;
    this.version = 0;
    this.c = defaultValue;
    this.i = defaultValue;
    this.p = void 0;
    __runInitializers(_init, 5, this);
  }
  get current() { return this.c; }
  set current(value) { this.p = this.c; this.c = value; this.version++; }
  get initial() { return this.i; }
  get previous() { return this.p; }
  reset(value = this.defaultValue) { this.p = void 0; this.i = value; this.c = value; this.version++; }
};
_init = __decoratorStart(null);
__decorateElement(_init, 2, "current", _current_dec, ValueHistory);
__decoratorMetadata(_init, ValueHistory);

var _direction_dec, _delta_dec, _a, _init2;
var Position = class extends (_a = ValueHistory, _delta_dec = [derived], _direction_dec = [derived], _a) {
  constructor(initialValue) {
    super({ x: initialValue.x, y: initialValue.y });
    __runInitializers(_init2, 5, this);
  }
  get delta() {
    return { x: this.current.x - this.initial.x, y: this.current.y - this.initial.y };
  }
  get direction() {
    const { current, previous } = this;
    if (!previous) return null;
    const dx = current.x - previous.x, dy = current.y - previous.y;
    if (!dx && !dy) return null;
    return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up";
  }
  get current() { return super.current; }
  set current(point) { super.current = { x: point.x, y: point.y }; }
  reset(point = this.defaultValue) { super.reset({ x: point.x, y: point.y }); }
};
_init2 = __decoratorStart(_a);
__decorateElement(_init2, 2, "delta", _delta_dec, Position);
__decorateElement(_init2, 2, "direction", _direction_dec, Position);
__decoratorMetadata(_init2, Position);

const p = new Position({ x: 1, y: 2 });
p.current = { x: 4, y: 6 };
const first = p.delta;
console.log(JSON.stringify(first), p.direction, computations);
console.log(p.delta === first, JSON.stringify(p.delta), p.direction, computations);
p.current = { x: 2, y: 6 };
console.log(p.delta === first, JSON.stringify(p.delta), p.direction, computations);
p.reset({ x: 0, y: 0 });
console.log(JSON.stringify(p.delta), p.direction, computations, Object.keys(p).includes("current"));
const keys = [];
for (const key in p) keys.push(key);
console.log(keys.includes("current"), Object.getOwnPropertyDescriptor(ValueHistory.prototype, "current").enumerable);
