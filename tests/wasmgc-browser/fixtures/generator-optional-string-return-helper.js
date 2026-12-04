// A generator that yields numbers and returns a string on one path, undefined on another (yaml's lexer:
// `*parseNext(next) { switch (next) { case "stream": return yield* this.parseStream(); ... } }`): its completion value is a
// string or undefined, and every way of stepping it sees it.
function* g(k) { yield 1; if (k) return "next"; }
class Lexer {
  *parseNext(next) { switch (next) { case "stream": return yield* this.parseStream(); case "doc": return yield* this.parseDoc(); } }
  *parseStream() { yield 1; return "doc"; }
  *parseDoc() { yield 2; return "stream"; }
  *lex(n) { let state = "stream"; for (let i = 0; i < n && state; i++) state = yield* this.parseNext(state); return state; }
}
export function run() {
  const out = [];
  for (const k of [1, 0]) {
    const it = g(k);
    out.push(JSON.stringify(it.next()) + " " + JSON.stringify(it.next()) + " " + JSON.stringify(it.next()));
    out.push([...g(k)].join(","));
  }
  const it = new Lexer().lex(3);
  const steps = [];
  let r;
  while (!(r = it.next()).done) steps.push(r.value);
  out.push(steps.join(",") + " -> " + r.value);
  out.push(String(new Lexer().parseNext("none").next().value));
  return out.join("\n");
}
