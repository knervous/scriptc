// A call bound to the layout of `{ extra: null, base }`: the callee's guarded read of the member that is null there is never
// reached, and the record beside it stays the caller's own (record-member-kept-and-written.ts) where nothing builds a Base.
interface Base { id: string; size?: number }
interface Holder { base: Base; extra?: Base | null }
const kept = new Map<string, Base>();
function keep(h: Holder): void { kept.set(h.base.id, h.base); if (h.extra) kept.set(h.extra.id, h.extra); }
function idOfExtra(h: Holder): string { return h.extra!.id; }
const held = { extra: null, base: { id: "held", size: 5 } };
keep(held);
for (const item of kept.values()) item.size = (item.size ?? 0) + 10;
console.log(held.base.size, kept.size, kept.get("held") === held.base);
try { console.log(idOfExtra(held)); } catch (error) { console.log(error instanceof TypeError, (error as Error).message); }
