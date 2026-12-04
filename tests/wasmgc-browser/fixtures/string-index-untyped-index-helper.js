// A string indexed by an untyped value (yaml's lexer: `let n = 0; n += yield* this.pushIndicators(); line[n]`, where
// the delegate's result is untyped): JavaScript's element read, as `s[k]` reads with any key.
function* push(k) { if (k > 0) { yield k; if (k > 99) yield* push(k - 1); return k; } return 0; }
function* lex(line) {
  let n = 0;
  while (line[n] === ",") n += yield* push(1);
  return line[n];
}
export function run() {
  const out = [];
  const it = lex(",,ab");
  let r;
  while (!(r = it.next()).done) out.push(r.value);
  out.push(r.value);
  const s = "hello";
  for (const k of JSON.parse('[0, 4, 5, -1, 1.5, "1", "length", null]')) out.push(String(s[k]));
  return out.join(",");
}
