// @native-any-only: interfaceClassArms with experimentalTsNativeAny
// @options: {"interfaceClassArms": true}
// A function used where one with a wider result (or a callback with a wider parameter) is expected hands over the
// record itself, not a copy: results, parameters, arrays and promises of records, and a write seen from both sides.
interface Mark { v: number }
interface Pass extends Mark { size: number; items: number[] }
const state: Pass = { v: -1, size: 2, items: [1] };
const holder: { read: () => Mark } = { read: (): Pass => state };
const a = holder.read();
a.v = 5;
console.log("literal", a === holder.read(), state.v);
const arrow = (): Pass => state;
const named: { read: () => Mark } = { read: arrow };
console.log("named arrow", named.read() === state);
function declared(): Pass { return state; }
const wide: () => Mark = declared;
console.log("declaration", wide() === state, wide() === wide());
const maybe: { read: () => Mark | null }[] = [{ read: (): Pass | null => state }];
console.log("nullable", maybe[0]!.read() === state);
let got: Mark | null = null;
const each = (f: (x: Pass) => void): void => { f(state); };
each((x: Mark) => { got = x; });
console.log("parameter", (got as Mark | null) === state);
const list: () => Mark[] = (): Pass[] => [state];
console.log("array", list()[0] === state);
const table = new Map<string, () => Mark>([["a", arrow]]);
console.log("map", table.get("a")!() === state);
const later: () => Promise<Mark> = async (): Promise<Pass> => state;
void later().then((x) => { console.log("promise", x === state); });
const passes: Pass[] = [state, { v: 1, size: 1, items: [] }];
const bump = (m: Mark): void => { m.v++; };
passes.forEach(bump);
console.log("callback of a list", passes.map((p) => p.v).join());
class Lamp { v = 1; glow(): number { return this.v * 2; } }
const lamp = new Lamp(), lamps = [lamp];
const readLamp = (): Lamp => lamp;
const lit: { read: () => Mark } = { read: readLamp };
lit.read().v = 7;
lamps.forEach(bump);
console.log("class instance", lit.read() === lamp, lamp.glow());
const outer: { hooks: { read: () => Mark } } = { hooks: { read: declared } };
const nested: { hooks: { read: () => Pass } } = { hooks: { read: declared } };
const widened: { hooks: { read: () => Mark } } = nested;
console.log("in a field of a field", outer.hooks.read() === state, widened.hooks.read() === state);
