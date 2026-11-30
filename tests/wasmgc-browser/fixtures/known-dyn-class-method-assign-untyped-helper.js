// A method of a JavaScript class replaced on one instance through a reference nothing types, then called on it and on
// another instance.
export class Lamp {
  constructor(w) { this.w = w; }
  glow() { return this.w * 2; }
}
function replace(o, f) { o.glow = f; return o; }
export function run() {
  const a = new Lamp(3), b = new Lamp(5), out = [];
  try { replace(a, function () { return -this.w; }); out.push("replaced"); } catch (e) { out.push(`replace threw ${e instanceof TypeError ? "TypeError" : "other"}`); }
  out.push(`${a.glow()} ${b.glow()} ${Object.keys(a).join(",")}`);
  return out.join("\n");
}
