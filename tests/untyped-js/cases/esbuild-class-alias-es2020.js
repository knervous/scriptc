// @ts-nocheck
// esbuild 0.27.0, 0.28.1 (format esm, platform node, target es2020, keepNames) from tests/untyped-js/esbuild-helpers/sources; written by gen.mjs.
var __defProp = Object.defineProperty;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });
var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);
const _Node = class _Node {
  constructor(name) {
    this.name = name;
    _Node.count++;
  }
  static make(n) {
    return new _Node(n);
  }
  clone() {
    return new _Node(this.name + "'");
  }
};
__name(_Node, "Node");
__publicField(_Node, "root", new _Node("root"));
__publicField(_Node, "count", 0);
let Node = _Node;
const Alias = Node;
console.log(Node.root.name, Node.count, Node.make("x").clone().name, Node.count, Alias === Node, Node.name);
function factory() {
  var _a;
  return _a = class {
    who() {
      return _a.name;
    }
  }, __name(_a, "Inner"), __publicField(_a, "self", _a), _a;
}
__name(factory, "factory");
const K = factory();
console.log(new K().who(), K.self === K, K.name);
const named = /* @__PURE__ */ __name(function() {
}, "named"), arrow = /* @__PURE__ */ __name(() => {
}, "arrow");
console.log(named.name, arrow.name);
