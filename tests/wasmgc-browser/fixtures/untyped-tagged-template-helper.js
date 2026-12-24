export function run() {
  const tag = (strings, ...values) => strings.raw.join("|") + "/" + strings.join("|") + "/" + values.join(",");
  console.log(JSON.stringify(tag`a${1}b\n${"x"}c`), JSON.stringify(tag`none`));
  const o = { p: "!", t(s, v) { return this.p + s[0] + v + s.length; } };
  console.log(o.t`q${7}r`);
  const seen = [], same = (s) => { seen.push(s); return s; };
  for (let i = 0; i < 2; i++) same`k${i}`;
  same`k${2}`;
  console.log(seen[0] === seen[1], seen[0] === seen[2], Object.isFrozen(seen[0]), Object.isFrozen(seen[0].raw), Object.keys(seen[0]).join());
  const d = Object.getOwnPropertyDescriptor(seen[0], "raw");
  console.log(d.writable, d.enumerable, d.configurable, "raw" in seen[0]);
  const a = JSON.parse("[1, 2]");
  Object.defineProperty(a, "tag", { value: "t" });
  Object.defineProperty(a, "shown", { value: "s", enumerable: true, writable: true, configurable: true });
  console.log(a.tag, a.shown, Object.keys(a).join(), a.length);
  try { "use strict"; a.tag = "u"; } catch (e) { console.log(e.name); }
  try { Object.defineProperty(a, "tag", { value: "v" }); } catch (e) { console.log(e.name, e.message); }
  delete a.shown;
  console.log(a.tag, Object.keys(a).join());
  try { Object.defineProperty(Object.freeze(JSON.parse("[1]")), "more", { value: 1 }); } catch (e) { console.log(e.name, e.message); }
}
