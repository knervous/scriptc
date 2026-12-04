// Generators that delegate to each other are circular in their own return types: the checker infers `any` for them (yaml's
// Parser: `*step()` → `*pop()` / `*document()` → `*step()`). They are generators over untyped values, in classes and at the top.
function* a(n) { yield n; if (n > 0) yield* b(n - 1); }
function* b(n) { yield -n; if (n > 0) yield* a(n - 1); return "b" + n; }
class Parser {
  constructor() { this.stack = [1, 2, 3, 2]; }
  *parse() { while (this.stack.length) yield* this.step(); }
  *step() {
    const top = this.stack[this.stack.length - 1];
    if (top === 2) return yield* this.inner(top);
    yield* this.pop();
  }
  *inner(t) { this.stack.pop(); yield { t }; if (this.stack.length > 9) yield* this.step(); return "inner"; }
  *pop() { const t = this.stack.pop(); yield { popped: t }; }
}
export function run() {
  const out = [];
  out.push([...a(4)].join(","));
  const it = b(1); out.push(JSON.stringify([it.next(), it.next(), it.next()]));
  out.push(JSON.stringify([...new Parser().parse()]));
  const s = new Parser().step(); out.push(JSON.stringify(s.next()) + " " + JSON.stringify(s.next()));
  return out.join("\n");
}
