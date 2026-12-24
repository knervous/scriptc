// @native-any-only: untyped values here are TS any
// A Map that sits in a union beside other data, reached from untyped code: its methods answer, and a JSON text made from an untyped holder has it as `{}`.
class Tag { id: number; constructor(id: number) { this.id = id; } }
type Mixed = Map<string, number> | number | Tag;
const make = (at: number): Mixed => at === 0 ? new Map([["a", 1], ["b", 2]]) : at === 1 ? 3 : new Tag(1);
const holder = { x: make(0), t: make(2) }, open: any = holder;
console.log(open.x instanceof Map, open.x.size, open.x.get("b"), open.x === holder.x, open.t.id);
console.log(JSON.stringify(open), JSON.stringify([open.x]), JSON.stringify(open.x));
console.log(JSON.stringify(open, (_key: string, value: any) => (value instanceof Map ? [...value.keys()] : value)));
const round: any = { m: open.x }; round.self = round;
try { JSON.stringify(round); } catch (e) { console.log(e instanceof TypeError); }
console.log(round.m.get("a"), JSON.stringify({ again: open.x }));
