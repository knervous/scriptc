// @known-defect(engine,native,native-any): `!` into a destination of the asserted reference type throws a TypeError where the value is narrowed; JavaScript keeps the null or undefined (`!` is type-only) and fails only at a later call or member read. A slot of a reference type cannot hold null and undefined apart, so this needs a representation change, not a lowering one.
// @known-defect-expect: run: exit:1 null is not representable in the target union
type Handler = (n: number) => string;
class Node2 { label = "n"; }
const handlers: Record<string, Handler | null> = { click: (n) => `click ${n}`, empty: null };
const items: (Node2 | null | undefined)[] = [new Node2(), null, undefined];
function own(type: string): Handler { return handlers[type]!; }
function at(i: number): Node2 { return items[i]!; }
const h = own("empty");
console.log(h === null, typeof h);
const n = at(2);
console.log(n === undefined, typeof n);
try { h(1); } catch (e) { console.log("call", (e as Error).name); }
try { console.log(n.label); } catch (e) { console.log("member", (e as Error).name); }
