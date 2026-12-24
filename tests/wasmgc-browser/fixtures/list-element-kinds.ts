// @native-any-only: `any` is a page value in the plain native lane: a list of functions crosses as a copy there, and an element popped by untyped code is a new object
// Lists of every kind of element through the same untyped operations: reads in and out of range, writes, holes, writes of length, frozen, sealed
// and non-extensible lists, Array.isArray, spread, JSON, identity and the methods. Typed code sees each change, and untyped code each of typed code's.
// A list of functions, Maps or Sets was no array to untyped code (SCRIPTC_WASMGC_NO_CALLBACK_LISTS=1).
interface Point { x: number; y?: string }
class Unit { hp = 1; hit(): number { return --this.hp; } }
type Tone = "low" | "high";
type Mixed = string | number | null;
const attempt = (run: () => unknown): string => { try { return show(run()); } catch (e) { return (e as Error).name; } };
const show = (v: any): string => typeof v === "string" ? JSON.stringify(v) : typeof v === "bigint" ? `${v}n` : typeof v === "function" ? `fn:${v(2)}` : v instanceof Unit ? `Unit${v.hp}`
  : Array.isArray(v) ? `[${Array.from(v, show).join()}]` : v !== null && typeof v === "object" && typeof v.size === "number" ? `Coll${v.size}` : v !== null && typeof v === "object" ? `{${Object.keys(v).map((k) => `${k}:${show(v[k])}`).join()}}` : String(v);

const untyped = (label: string, list: any, more: any): void => {
  const line = (what: string, ...rs: (() => unknown)[]): void => console.log(label, what, rs.map(attempt).join(" "));
  const first = list[0], n = list.length;
  line("read", () => list, () => list[1], () => list["1"], () => list[n], () => list[-1], () => list[0.5], () => list.nothing, () => list.at(-1), () => Object.keys(list), () => 0 in list, () => n in list, () => Object.hasOwn(list, "length"));
  line("same", () => list[0] === first, () => list.includes(first), () => list.indexOf(first), () => list.includes(more), () => list === [...[list]][0], () => Array.isArray(list), () => typeof list, () => Object.prototype.toString.call(list));
  line("write", () => list[1] = more, () => list[1] === more, () => list[n] = more, () => list.length, () => list.push(more, first), () => list.pop() === first, () => list);
  line("walk", () => [...list], () => { const [a, , b = "none"] = list; return [a, b]; }, () => { let k = 0; for (const x of list) if (x === more) k++; return k; }, () => { let s = ""; for (const k in list) s += k; return s; }, () => list.map((x: any) => x === more), () => list.filter((x: any) => x !== more).length);
  line("copy", () => list.slice(1), () => list.concat([more], more).length, () => list.slice().reverse()[0] === list[list.length - 1], () => [...list, 1].length, () => Array.from(list).length, () => list.slice() === list, () => list.splice(1, 1, more, more).length, () => list.length);
  line("length", () => list.length = 2, () => list, () => list[2], () => { list.length = 4; return list.length; }, () => 3 in list, () => list[3], () => Object.keys(list), () => list);
  line("fill", () => { list[2] = first; list[3] = first; return list; }, () => { list[2] = more; return 2 in list; }, () => Object.keys(list));
  line("far", () => { list[6] = more; return list.length; }, () => 5 in list, () => list[5], () => { let k = 0; list.forEach(() => { k++; }); return k; }, () => { list.length = 4; return list; });
};
const locked = (label: string, list: any, more: any): void => {
  const before = list[0];
  console.log(label, "frozen", [() => Object.freeze(list) === list, () => Object.isFrozen(list), () => Object.isSealed(list), () => Object.isExtensible(list), () => { list[0] = more; return list[0]; }, () => list[0] === before,
    () => { list[list.length] = more; return list.length; }, () => list.push(more), () => list.shift(), () => list.reverse(), () => { list.length = 0; return list.length; }, () => list.length, () => [...list].length].map(attempt).join(" "));
};
const json = (v: any): string => { try { return JSON.stringify(v); } catch (e) { return (e as Error).name; } };

const numbers: number[] = [1.5, -0, NaN], ints: number[] = [1, 2, 3], strings: string[] = ["a", "", "é"], flags: boolean[] = [true, false, true], tones: Tone[] = ["low", "high", "low"];
const points: Point[] = [{ x: 1 }, { x: 2, y: "b" }, { x: 3 }], units: Unit[] = [new Unit(), new Unit(), new Unit()], nested: number[][] = [[1], [], [2, 3]], deep: Point[][] = [[{ x: 1 }], [], [{ x: 2 }]];
const mixed: Mixed[] = ["a", 1, null], maybe: (Point | null)[] = [{ x: 1 }, null, { x: 2 }], absent: (number | undefined)[] = [1, undefined, 3], calls: ((n: number) => number)[] = [(n) => n, (n) => n * 2, (n) => n * 3];
const bigs: bigint[] = [1n, 2n, 3n], maps: Map<string, number>[] = [new Map(), new Map([["a", 1]]), new Map()], sets: Set<string>[] = [new Set(["q"]), new Set(), new Set()], pairs: [number, string][] = [[1, "a"], [2, "b"], [3, "c"]], anys: any[] = [1, "a", null], unknowns: unknown[] = [1, "a", null];

console.log(json(numbers), json(ints), json(strings), json(flags), json(tones), json(points), json(units), json(nested), json(deep), json(mixed), json(maybe), json(absent), json(calls), json(bigs), json(pairs), json(anys), json(unknowns));
untyped("numbers", numbers, 9.25); untyped("ints", ints, 9); untyped("strings", strings, "z"); untyped("flags", flags, false); untyped("tones", tones, "high");
untyped("points", points, { x: 9 } satisfies Point); untyped("units", units, new Unit()); untyped("nested", nested, [9] satisfies number[] as number[]); untyped("deep", deep, [{ x: 9 }] satisfies Point[] as Point[]);
untyped("mixed", mixed, "z"); untyped("maybe", maybe, null); untyped("absent", absent, 9); untyped("calls", calls, (n: number) => n + 9); untyped("bigs", bigs, 9n);
untyped("maps", maps, new Map([["z", 9]])); untyped("sets", sets, new Set(["z"])); untyped("pairs", pairs, [9, "z"] as [number, string]); untyped("anys", anys, "z"); untyped("unknowns", unknowns, "z");

/* Typed code after it, and untyped code after typed code. */
numbers.push(4); strings[0] += "!"; points[0]!.x += 10; units[0]!.hit(); nested[0]!.push(5); mixed.push(null, 7); absent.length = 1; pairs[0]![1] = "typed"; bigs[0] = 77n;
console.log(numbers.length, numbers[1], strings.join("|"), points.map((p) => p.x).join(), units[0]!.hp, nested[0]!.join(), mixed.length, absent.length, calls[1]!(1), pairs[0]!.join(), String(bigs[0]!));
console.log(attempt(() => numbers), attempt(() => strings), attempt(() => points), attempt(() => units), attempt(() => nested), attempt(() => mixed), attempt(() => absent), attempt(() => pairs), attempt(() => bigs));

/* Callbacks and collections on the page: an array there too, with the functions callable and the page's own function stored. */
const steps: ((n: number) => number)[] = [(n) => n + 1, (n) => n * 10], tables: Map<string, number>[] = [new Map([["a", 1]])], page: any = globalThis;
page.__steps = steps; page.__tables = tables;
console.log(page.eval("[Array.isArray(__steps), __steps.length, __steps.map((f) => f(3)), __steps.reduce((n, f) => f(n), 1), __steps[0] === __steps[0], Array.isArray(__tables), __tables.length].join()"));
page.eval("__steps[1] = (n) => n - 1; __steps.push((n) => n * 2)");
console.log(steps.length, steps.map((f) => f(3)).join(), (steps as any)[2](4), tables[0]!.get("a"));
const fixed: number[] = [1.5, 2.5], words: string[] = ["a", "b"], spots: Point[] = [{ x: 1 }, { x: 2 }], troop: Unit[] = [new Unit(), new Unit()], rows: number[][] = [[1], [2]], blend: Mixed[] = ["a", 1], runs: ((n: number) => number)[] = [(n) => n, (n) => n], large: bigint[] = [1n, 2n], pair: [number, string] = [1, "a"];
locked("numbers", fixed, 9); locked("strings", words, "z"); locked("points", spots, { x: 9 } satisfies Point); locked("units", troop, new Unit()); locked("nested", rows, [9]); locked("mixed", blend, null);
locked("calls", runs, (n: number) => n + 9); locked("bigs", large, 9n); locked("pair", pair, 9);
console.log(attempt(() => fixed.push(1)), attempt(() => { words[0] = "q"; return words; }), attempt(() => runs.pop()), attempt(() => spots.length = 0));
export {};
