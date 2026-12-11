// `delete` as a value, library constructors as values, and dates made from untyped values.
const t = (n: string, f: () => unknown) => { try { console.log(n, f()); } catch (e) { console.log(n, "threw", String(e)); } };
class Def { kind = "def"; }
class Editors { editors: { [id: string]: Def } = { a: new Def() }; remove(id: string) { if (delete this.editors[id]) return Object.keys(this.editors).length; return -1; } }
t("delete", () => new Editors().remove("a"));
// constructors as values
const constraints: { name: string; constraint?: unknown }[] = [{ name: "locations", constraint: Array }, { name: "e", constraint: Error }, { name: "n" }];
t("ctors", () => constraints.map((c) => typeof c.constraint).join() + ([] instanceof (constraints[0]!.constraint as any)));
t("date", () => { const o: any = { source: 5 }; return new Date(o.source).getTime(); });
t("date 2", () => { const o: { [k: string]: unknown } = { source: "2020-01-02T00:00:00Z" }; return new Date(o.source as any).getTime(); });
