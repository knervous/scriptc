// Reads of keys an object does not have (dyn-absent-key-reads.ts).
function flagOf(o) { return o.pinned; }
function nameOf(o) { return o.toString === Object.prototype.toString; }

export function run() {
  const out = [];
  const plain = { id: 1 };
  for (let i = 0; i < 3; i++) out.push(String(flagOf(plain)));
  plain.pinned = "now";
  out.push(String(flagOf(plain)));
  const base = { pinned: "inherited" };
  const child = Object.create(base);
  child.id = 2;
  out.push(String(flagOf(child)));
  const bare = Object.create(null);
  bare.id = 3;
  out.push(String(flagOf(bare)));
  const again = { id: 4 };
  out.push(String(flagOf(again)), String(nameOf(again)), String("pinned" in again));
  delete plain.pinned;
  out.push(String(flagOf(plain)));
  return out.join(" ");
}
