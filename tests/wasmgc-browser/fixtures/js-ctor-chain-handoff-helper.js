// Walks over linked objects of one constructor (`x = x.next`), each step's receiver read through its cache. The chains
// here also hold a plain object with the same keys, an object of another constructor, and nodes converted while the
// walk runs (by a getter it reads, by valueOf under `+`, and by a store of its own), so each step must fall back as
// JavaScript reads them.
function Node(id, weight) { this.id = id; this.weight = weight; this.next = null; this.mark = 0; }
function Twin(id, weight) { this.id = id; this.weight = weight; this.next = null; this.mark = 0; }
let probe = null;
function chain(n, Kind) {
  let head = null;
  for (let i = n - 1; i >= 0; i--) { const x = new Kind(i, i * 2); x.next = head; head = x; }
  return head;
}
function at(head, k) { let x = head; for (let i = 0; i < k; i++) x = x.next; return x; }
export function walk(head) {
  let x = head, s = "";
  while (x !== null) {
    s += x.id + "/" + x.weight + (x.mark ? "*" : "") + " ";
    x.mark = x.mark + 1;
    x = x.next;
  }
  return s;
}
export function walkWithGetter(head, g) {
  let x = head, s = "";
  while (x !== null) {
    s += x.id + "/" + x.weight + " ";
    s += g.tick;
    s += ":" + x.weight + " ";
    x = x.next;
  }
  return s;
}
export function walkWithValueOf(head, v) {
  let x = head, s = "";
  while (x !== null) {
    s += x.weight + (v + 0) + "|" + x.weight + " ";
    x = x.next;
  }
  return s;
}
export function walkConvertingOwn(head) {
  let x = head, s = "";
  while (x !== null) {
    s += x.weight + " ";
    if (x.id === 2) x.weight = "two";
    if (x.id === 3) x.extra = 3;
    s += x.weight + (x.extra ?? "") + " ";
    x = x.next;
  }
  return s;
}
export function cases() {
  const out = [];
  out.push(walk(chain(5, Node)), walk(chain(5, Node)));
  // A plain object with the same keys in the middle of the chain, and another constructor's object.
  const mixed = chain(5, Node), plain = { id: "p", weight: 7, next: at(mixed, 3), mark: 0 };
  at(mixed, 1).next = plain;
  const twin = new Twin("t", 9); twin.next = at(mixed, 4).next; at(mixed, 4).next = twin;
  out.push(walk(mixed), walk(mixed));
  // A getter the walk reads converts the node after the current one (a string into its int field).
  const g1 = chain(5, Node);
  probe = at(g1, 2);
  out.push(walkWithGetter(g1, { get tick() { if (probe) { probe.next.weight = "w"; probe = null; } return "t"; } }));
  // valueOf, run by `+`, adds a key to the current node's successor and changes its weight.
  const g2 = chain(5, Node);
  let n = 0;
  out.push(walkWithValueOf(g2, { valueOf() { if (++n === 2) { const y = at(g2, 2); y.extra = 1; y.weight = 1.5; } return 0; } }));
  // The walk's own stores convert nodes it is on.
  out.push(walkConvertingOwn(chain(5, Node)), walkConvertingOwn(chain(5, Node)));
  return out;
}
// What a project-gen run of the walks sees when every chain is of Node objects (pgo/js-pgo-ctor-chain-handoff.train.mjs).
export function trainWalks() {
  const out = [];
  for (let r = 0; r < 3; r++) {
    out.push(walk(chain(6, Node)), walkWithGetter(chain(4, Node), { tick: "t" }), walkWithValueOf(chain(4, Node), 1));
    const own = chain(2, Node);
    out.push(walkConvertingOwn(own));
  }
  return out.length;
}
