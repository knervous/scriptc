// @ts-nocheck
// A class over a page constructor chosen by a condition (@dnd-kit/dom's ResizeNotifier: `canUseDOM ? ResizeObserver :
// class MockResizeObserver {…}`, as esbuild bundles it). On a native page the base is the page's own ResizeObserver; under
// Node, the mock. Instances are the base's own objects with the class's prototype: they keep the base's members,
// answer instanceof and `constructor` for the class and the base, and hold the fields and private state the constructor
// gives them.
var __typeError = (msg) => {
  throw TypeError(msg);
};
var __accessCheck = (obj, member, msg) => member.has(obj) || __typeError("Cannot " + msg);
var __privateGet = (obj, member, getter) => (__accessCheck(obj, member, "read from private field"), getter ? getter.call(obj) : member.get(obj));
var __privateAdd = (obj, member, value) => member.has(obj) ? __typeError("Cannot add the same private member more than once") : member instanceof WeakSet ? member.add(obj) : member.set(obj, value);
var __privateSet = (obj, member, value, setter) => (__accessCheck(obj, member, "write to private field"), setter ? setter.call(obj, value) : member.set(obj, value), value);

var canUseDOM = typeof window !== "undefined" && typeof window.document !== "undefined" && typeof window.document.createElement !== "undefined";
var Observer = canUseDOM ? ResizeObserver : class MockResizeObserver {
  constructor(callback) { this.callback = callback; }
  observe() {}
  unobserve() {}
  disconnect() {}
};
var _initialized;
var ResizeNotifier = class extends Observer {
  constructor(callback) {
    super((entries) => {
      if (!__privateGet(this, _initialized)) {
        __privateSet(this, _initialized, true);
        return;
      }
      callback(entries, this);
    });
    __privateAdd(this, _initialized, false);
    this.label = "notifier";
  }
};
_initialized = new WeakMap();
// A subclass of the subclass: its own prototype comes first.
var NamedNotifier = class extends ResizeNotifier {
  constructor(name) {
    super(() => {});
    this.name = name;
  }
};

const n = new ResizeNotifier(() => {});
console.log(typeof n.observe, typeof n.unobserve, typeof n.disconnect);
console.log(n instanceof ResizeNotifier, n instanceof Observer, n.constructor === ResizeNotifier, Object.getPrototypeOf(n) === ResizeNotifier.prototype);
console.log(n.label, __privateGet(n, _initialized), _initialized.has(n));
const named = new NamedNotifier("x");
console.log(named instanceof NamedNotifier, named instanceof ResizeNotifier, named instanceof Observer, named.constructor === NamedNotifier, named.name, named.label);
console.log(Object.getPrototypeOf(NamedNotifier.prototype) === ResizeNotifier.prototype, typeof ResizeNotifier);
let threw = "no";
try { ResizeNotifier(() => {}); } catch (e) { threw = e instanceof TypeError; }
console.log("call", threw);
n.disconnect();
named.disconnect();
