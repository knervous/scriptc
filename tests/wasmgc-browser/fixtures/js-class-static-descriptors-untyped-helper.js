// @ts-nocheck
// The classes reach the descriptor reads only as values an untyped helper holds.
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
export class Gauge {
  constructor(n) { this.n = n; }
  static make(n) { return new Gauge(n); }
  static get kind() { return "gauge"; }
  static set unit(v) { Gauge.u = v; }
  static label = "g";
}
export class Dial extends Gauge {
  static spin() { return "spin"; }
}
const show = (d) => d === undefined ? "undefined" : typeof d !== "object" ? `non-object ${typeof d}` :
  Object.keys(d).map((k) => `${k}=${typeof d[k] === "function" ? "fn" : String(d[k])}`).join(",");
const ownOf = (cls, name) => __getOwnPropDesc(cls, name);
// As esbuild's decorator helper does for a static member: the class's own member's descriptor, then the same descriptor
// defined back.
function redefine(target, name) {
  const desc = __getOwnPropDesc(target, name);
  __defProp(target, name, desc);
  return desc;
}
export function run(log) {
  for (const name of ["make", "kind", "unit", "label", "missing"]) log(`Gauge ${name} ${show(ownOf(Gauge, name))}`);
  for (const name of ["make", "kind", "spin"]) log(`Dial ${name} ${show(ownOf(Dial, name))}`);
  log(`names ${__getOwnPropNames(Gauge).join(",")} / ${__getOwnPropNames(Dial).join(",")}`);
  for (const name of ["make", "kind", "unit"]) redefine(Gauge, name);
  Gauge.unit = "cm";
  log(`after ${Gauge.make(3).n} ${Gauge.kind} ${Gauge.u} ${Dial.make(4).n} ${Dial.kind} ${Dial.spin()}`);
}
