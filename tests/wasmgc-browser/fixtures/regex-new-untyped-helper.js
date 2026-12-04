// `new RegExp(pattern, flags)` with values untyped code holds (zod builds its string checks this way).
export function run(inputs) {
  const out = [];
  for (let i = 0; i < inputs.length; i++) {
    const p = inputs[i][0], f = inputs[i][1];
    try { const re = f === undefined ? new RegExp(p) : new RegExp(p, f); out.push(`${re.source}/${re.flags} ${re.test("ab1AB")}`); }
    catch (e) { out.push(e.constructor.name); }
  }
  const lit = /a.c/gi;
  out.push(String(new RegExp(lit)), String(new RegExp(lit, "m")), String(new RegExp(undefined)), String(new RegExp(12, undefined)));
  return out.join(" | ");
}
