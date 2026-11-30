export class Tracked { constructor() { this.x = 1; this.y = 2; this.label = "t"; } get length() { return Math.hypot(this.x, this.y); } scale(k) { this.x *= k; } }
export function run() {
  const t = new Tracked();
  t.x = 3;
  const c = structuredClone(t);
  const out = [c instanceof Tracked, Object.getPrototypeOf(c) === Object.prototype, JSON.stringify(c), Object.keys(c).join(), typeof c.scale, "length" in c];
  t.scale(2);
  out.push(String(t.x), JSON.stringify(c));
  return out.join(" ");
}
