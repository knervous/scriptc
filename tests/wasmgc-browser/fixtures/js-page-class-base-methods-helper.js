// A class over a page constructor with methods of its own, one overriding the base's and calling it through `super`
// (@dnd-kit/abstract's ActivationController over AbortController): instances are the page's own controllers, so the
// signal is a real one whose listeners hear the abort the override passes on.
var __typeError = (msg) => {
  throw TypeError(msg);
};
var __accessCheck = (obj, member, msg) => member.has(obj) || __typeError("Cannot " + msg);
var __privateGet = (obj, member, getter) => (__accessCheck(obj, member, "read from private field"), getter ? getter.call(obj) : member.get(obj));
var __privateAdd = (obj, member, value) => member.has(obj) ? __typeError("Cannot add the same private member more than once") : member instanceof WeakSet ? member.add(obj) : member.set(obj, value);
var __privateSet = (obj, member, value, setter) => (__accessCheck(obj, member, "write to private field"), setter ? setter.call(obj, value) : member.set(obj, value), value);

var ActivationController = class extends AbortController {
  constructor(constraints, onActivate) {
    super();
    this.constraints = constraints;
    this.onActivate = onActivate;
    this.activated = false;
    for (const constraint of constraints != null ? constraints : []) {
      constraint.controller = this;
    }
  }
  onEvent(event) {
    var _a;
    if (this.activated) return;
    if ((_a = this.constraints) == null ? void 0 : _a.length) {
      for (const constraint of this.constraints) {
        constraint.onEvent(event);
      }
    } else {
      this.activate(event);
    }
  }
  activate(event) {
    if (this.activated) return;
    this.activated = true;
    this.onActivate(event);
  }
  abort(event) {
    this.activated = false;
    super.abort(event);
  }
};
var _controller;
var ActivationConstraint = class {
  constructor(options) {
    this.options = options;
    this.aborted = 0;
    __privateAdd(this, _controller);
  }
  set controller(controller) {
    __privateSet(this, _controller, controller);
    controller.signal.addEventListener("abort", () => this.abort());
  }
  activate(event) {
    var _a;
    (_a = __privateGet(this, _controller)) == null ? void 0 : _a.activate(event);
  }
  onEvent(event) {
    if (event === "go") this.activate(event);
  }
  abort() {
    this.aborted++;
  }
};
_controller = new WeakMap();

export function run(out) {
const seen = [];
const constraint = new ActivationConstraint({ delay: 1 });
const c = new ActivationController([constraint], (e) => seen.push("activated " + e));
c.signal.addEventListener("abort", () => seen.push("abort heard " + c.signal.aborted + " " + c.signal.reason));
c.onEvent("wait");
c.onEvent("go");
out(`${seen.join(" | ")} ${c.activated}`);
c.abort("stop");
out(`${seen.join(" | ")} ${c.activated} ${c.signal.aborted} ${c.signal.reason} ${constraint.aborted}`);
out(`${c instanceof ActivationController} ${c instanceof AbortController} ${c.constructor === ActivationController} ${typeof c.activate} ${Object.keys(ActivationController.prototype).length} ${typeof ActivationController.prototype.abort}`);
const plain = new ActivationController(null, (e) => seen.push("plain " + e));
plain.onEvent("x");
out(`${seen.at(-1)} ${plain.activated}`);
}
