// Constructors nested in a module factory, as a bundled CommonJS package has them (React's FiberNode): each reads `this`
// through a local. A project-gen run (pgo/js-pgo-ctor-guards.train.mjs) saw only Cell objects at every access below.
const lib = (function () {
  function Cell(tag, key) {
    this.tag = tag;
    this.key = key;
    this.next = this.child = null;
    this.flags = 0;
  }
  function Other(tag, key) {
    this.tag = tag;
    this.key = key;
    this.next = this.child = null;
    this.flags = 0;
  }
  function chain(n, tag, Kind) {
    let head = null;
    for (let i = n - 1; i >= 0; i--) {
      const c = new Kind(tag + (i % 3), "k" + i);
      c.flags = i % 2 ? 2 : 0;
      c.next = head;
      head = c;
    }
    return head;
  }
  function walk(head) {
    let sum = 0, keys = "";
    for (let x = head; x !== null; x = x.next) {
      if (x.tag === 5) sum += 100;
      if (x.flags & 2) sum += 10;
      sum += x.tag;
      keys += x.key;
    }
    return sum + " " + keys;
  }
  function retag(x, v) { x.tag = v; x.flags = x.flags | 4; return x.tag; }
  function make(tag, key) { return new Cell(tag, key); }
  return { Cell, Other, chain, walk, retag, make };
})();
export const Cell = lib.Cell, Other = lib.Other, chain = lib.chain, walk = lib.walk, retag = lib.retag, make = lib.make;
