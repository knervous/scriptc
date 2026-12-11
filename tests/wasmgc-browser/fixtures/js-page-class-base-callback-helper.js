// A class over a page constructor (the page's EventTarget, a mock where there is none) whose constructor holds an
// arrow function that returns early (@dnd-kit/dom's ResizeNotifier passes one to super()), and keeps its state in
// esbuild's private-field helpers: instances are the page's own objects with the class's prototype and fields.
var __typeError = (msg) => {
  throw TypeError(msg);
};
var __accessCheck = (obj, member, msg) => member.has(obj) || __typeError("Cannot " + msg);
var __privateGet = (obj, member, getter) => (__accessCheck(obj, member, "read from private field"), getter ? getter.call(obj) : member.get(obj));
var __privateAdd = (obj, member, value) => member.has(obj) ? __typeError("Cannot add the same private member more than once") : member instanceof WeakSet ? member.add(obj) : member.set(obj, value);
var __privateSet = (obj, member, value, setter) => (__accessCheck(obj, member, "write to private field"), setter ? setter.call(obj, value) : member.set(obj, value), value);
var Target = typeof EventTarget !== "undefined" ? EventTarget : class MockTarget {
  addEventListener() {}
  dispatchEvent() { return true; }
};
var _seen;
var Notifier = class extends Target {
  constructor(callback) {
    super();
    __privateAdd(this, _seen, 0);
    this.label = "notifier";
    this.addEventListener("ping", (event) => {
      __privateSet(this, _seen, __privateGet(this, _seen) + 1);
      if (__privateGet(this, _seen) < 2) return;
      callback(event.type, this);
    });
  }
};
_seen = new WeakMap();
export function run(out) {
  const heard = [];
  const n = new Notifier((type, self) => heard.push(`${type} ${self === n}`));
  n.dispatchEvent(new Event("ping"));
  n.dispatchEvent(new Event("ping"));
  out(`${heard.join(",")} ${__privateGet(n, _seen)} ${n.label}`);
  out(`${n instanceof Notifier} ${n instanceof Target} ${n.constructor === Notifier} ${Object.getPrototypeOf(n) === Notifier.prototype}`);
}
