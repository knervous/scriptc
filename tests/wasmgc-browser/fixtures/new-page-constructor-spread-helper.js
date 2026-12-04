// `new F(...args, body)` over a page constructor held in a binding, with the argument list built at run time: zod v4
// compiles its fast paths this way (`const F = Function; return new F(...args, lines.join("\n"))`), after probing
// `new F("")` to see whether the page allows code generation.
class Doc {
  constructor(args = []) { this.content = []; this.args = args; }
  write(line) { this.content.push(line); }
  compile() {
    const F = Function;
    const args = this?.args;
    const lines = [...(this?.content ?? []).map((x) => `  ${x}`)];
    return new F(...args, lines.join("\n"));
  }
}
export function run() {
  let allows;
  try { const F = Function; new F(""); allows = true; } catch { allows = false; }
  const d = new Doc(["x", "y"]);
  d.write("return x * y;");
  const f = d.compile();
  const none = new Doc();
  none.write("return 7;");
  return [allows, typeof f, f(6, 7), none.compile()()].join(" ");
}
