// A record held under its own type in a member of another record, given where an interface with a wider member is expected:
// the callee keeps the member, and a write through what it kept is a write to the caller's record.
interface Base { id: string; size?: number; tags?: string[] }
interface Holder { base: Base; extra?: Base | null }
interface Outer { inner: Holder; note?: string }
interface Group { items: Base[]; title?: string }

const kept = new Map<string, Base>();
function keep(h: Holder): void { kept.set(h.base.id, h.base); if (h.extra) kept.set(h.extra.id, h.extra); }
function keepOuter(o: Outer): void { keep(o.inner); }
function keepAll(g: Group): void { for (const item of g.items) kept.set(item.id, item); }

// The record is written in place in its holder.
const literal = { extra: null, base: { id: "literal", size: 5 } };
keep(literal);
// The record has a name of its own.
const named = { id: "named", size: 5 };
const holder = { extra: null, base: named };
keep(holder);
// Two levels down.
const deep = { inner: { extra: null, base: { id: "deep", size: 5 } } };
keepOuter(deep);
// What a function answers.
const make = (id: string) => ({ base: { id, size: 5 }, extra: null });
const made = make("made");
keep(made);
// In a list below a member.
const group = { items: [{ id: "one", size: 5 }, { id: "two", size: 6 }] };
keepAll(group);
// One branch is held, the other is written in place.
const either = (n: number): void => keep(n > 0 ? holder : { base: { id: "branch" } });
either(1); either(0);
// The parameter is an intersection.
interface Named { name?: string }
function keepNamed(h: Holder & Named): void { kept.set(h.base.id, h.base); }
const both = { name: "n", base: { id: "both", size: 5 } };
keepNamed(both);
// The write goes through one of two types that each declare the member.
interface Left { id: string; when?: string }
interface Right { id: string; when?: string; right?: boolean }
interface Menu { entry: Left | Right }
const entries: (Left | Right)[] = [];
function keepEntry(m: Menu): void { entries.push(m.entry); }
const menu = { entry: { id: "entry", when: "before" } };
keepEntry(menu);
for (const entry of entries) entry.when = "after";
// The member's type is written out twice, and the write goes through the other one.
interface Pair { one: { id: string; when?: string }; two?: string }
const pairs: { id: string; when?: string }[] = [];
function keepPair(p: Pair): void { pairs.push(p.one); }
const pair = { one: { id: "pair", when: "before" } };
keepPair(pair);
for (const item of pairs) item.when = "after";

for (const item of kept.values()) item.size = (item.size ?? 0) + 10;
console.log(literal.base.size, named.size, holder.base === named, deep.inner.base.size, made.base.size);
console.log(group.items.map((item) => item.size).join(), kept.get("named") === named, kept.get("literal") === literal.base);
console.log([...kept.values()].map((item) => `${item.id} ${item.size}`).join("; "));
console.log(both.base.size, menu.entry.when, pair.one.when);
