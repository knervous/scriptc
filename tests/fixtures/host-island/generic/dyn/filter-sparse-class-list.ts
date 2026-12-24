// A filter over a list that can have missing elements, fused into a loop: the loop's own conversion is compiled.
class Tier { n = 1; constructor(n: number) { this.n = n; } }
class Stage {
  a: Tier[] = [];
  add(t: Tier): void { this.a.push(t); }
  drop(x: Tier | null): void { this.a = this.a.filter((t) => t !== x); }
  odd(i: number, t: Tier): void { this.a = [...this.a, t].sort((p, q) => q.n - p.n); this.a[i] = this.a[0] ?? t; }
}
const s = new Stage(), a = new Tier(1); s.add(a); s.add(new Tier(2)); s.odd(4, new Tier(3)); console.log(s.a.length); s.drop(a); console.log(s.a.length, s.a.map((t) => t.n).join());
s.odd(3, a); s.drop(null); console.log(s.a.length);
