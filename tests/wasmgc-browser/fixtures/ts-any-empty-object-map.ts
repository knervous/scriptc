// @native-any-only: a TypeScript program with `any` fields (a project-gen copy of JavaScript) builds with --native-any
// An empty object literal stored into `any` (a field used as a map) is the extensible object JavaScript makes: keys
// added, read, deleted, listed and serialized as in Node (frontend/lowering/lowerer.ts, expected dyn).
class Registry {
  declare entries: any; declare order: any;
  constructor() { this.entries = {}; this.order = {}; }
  put(name: string, value: any) { if (!this.entries[name]) this.order[name] = Object.keys(this.order).length; this.entries[name] = value; return this; }
  take(name: string) { const v = this.entries[name]; delete this.entries[name]; return v; }
}
const r = new Registry().put("b", 2).put("a", { n: 1 }).put("10", "ten").put("2", [1, 2]).put("b", 3);
const out: any[] = [Object.keys(r.entries).join(","), JSON.stringify(r.entries), "a" in r.entries, Object.prototype.hasOwnProperty.call(r.entries, "zz")];
const seen: string[] = [];
for (const k in r.order) seen.push(k + "=" + r.order[k]);
out.push(seen.join(" "), JSON.stringify(r.take("a")), Object.keys(r.entries).length, r.entries.b, typeof r.entries.missing);
const bag: any = {};
bag.x = 1; bag["y z"] = 2; bag[3] = "three";
out.push(JSON.stringify(bag), Object.entries(bag).length);
console.log(out.join(" | "));
