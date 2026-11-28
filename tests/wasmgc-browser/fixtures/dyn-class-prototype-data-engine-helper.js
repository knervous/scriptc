class Loader { constructor() { this.n = 2; } }
Loader.prototype.tag = "t";
Loader.prototype.scale = function (x) { return x * this.n; };
function readTag(o) { return o.tag; }
function scaleOf(o) { return typeof o.scale; }
export function run() {
  const l = new Loader();
  return [readTag(l), scaleOf(l)].join(",");
}
