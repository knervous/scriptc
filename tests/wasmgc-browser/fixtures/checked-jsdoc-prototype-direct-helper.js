/**
 * @constructor
 * @param {number} n
 */
export function Box(n) { const k = n * 2; if (k > 100) return; }
Box.prototype.kind = "box";
Box.prototype.twice = function () { return this.kind + this.kind; };

/**
 * @constructor
 * @param {number} a
 */
export function Half(a) { const h = a / 2; if (h > 10) return; }

const isBox = (v) => Object.getPrototypeOf(v) === Box.prototype;

export function run(log) {
  const b = new Box(3);
  log(String(isBox(b)) + " " + b.kind + " " + b.twice() + " " + (b.constructor === Box));
  const big = new Box(60);
  log(String(isBox(big)) + " " + big.kind + " " + JSON.stringify(new Box("70")) + " " + isBox(new Box("2")));
  Box.prototype.kind = "crate";
  log(new Box("1").twice() + " " + b.kind);
  Half.prototype.tag = "h";
  const h = new Half(4);
  log(String(Object.getPrototypeOf(h) === Half.prototype) + " " + h.tag + " " + new Half("40").tag + " " + Object.keys(new Half(1)).length);
  Half.prototype = { tag: "swapped" };
  log(new Half(9).tag + " " + h.tag + " " + new Half("9").tag + " " + Half.length);
}
