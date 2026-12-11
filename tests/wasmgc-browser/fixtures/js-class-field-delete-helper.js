// @ts-nocheck
// Untyped code deleting a compiled class instance's fields, then reading them, testing for them, listing the keys and
// writing one back.
export function strip(o) {
  delete o.count;
  delete o.title;
  delete o["shape"];
}
export function look(o) {
  return [o.count, o.title, o.shape, "count" in o, "title" in o, Object.prototype.hasOwnProperty.call(o, "shape"),
    o.hasOwnProperty("kept"), Object.keys(o).join(","), JSON.stringify(o)].map(String).join(" ");
}
export function restore(o) {
  o.title = "back";
}
export function fill(o) {
  o.width = 2;
  o.depth = 3;
}
export function trim(o) {
  delete o.width;
}
export class Plain {
  constructor() { this.count = 4; this.title = "four"; this.shape = { w: 4 }; this.kept = true; }
}
