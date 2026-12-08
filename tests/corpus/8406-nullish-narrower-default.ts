// `stored ?? { ok: true, summary: "" }` where the default lacks a field the stored record has: the checker types the
// result as the default's shape, and a spread of it is completed by the fields after it.
interface Check { ok: boolean; summary: string; busy: boolean }
type Checks = Readonly<Record<string, Check>>;
const checking = (checks: Checks, quest: string): Checks => ({ ...checks, [quest]: { ...(checks[quest] ?? { ok: true, summary: "" }), busy: true } });
let checks: Checks = { a: { ok: false, summary: "two errors", busy: false } };
checks = checking(checking(checks, "a"), "b");
console.log(Object.entries(checks).map(([key, c]) => `${key} ${c.ok} ${c.summary || "-"} ${c.busy}`).join("; "));

const find = (name: string): Check | undefined => checks[name];
const shown = find("a") ?? { ok: true, summary: "nothing" };
const other = find("zz") ?? { ok: true, summary: "nothing" };
console.log(shown.ok, shown.summary, other.ok, other.summary);
const either = find("zz") || { ok: false, summary: "or" };
console.log(either.summary);
