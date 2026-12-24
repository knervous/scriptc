// `===` over number | undefined, number | null, boolean | undefined and all three, between fields, locals and values: decided
// on the stored bits, so NaN, -0, undefined, null and a field never written must come out as JavaScript has them.
interface Slot { w?: number; h: number | null; on?: boolean; deep: number | null | undefined; both: boolean | null }
class Task { width: number | undefined; height: number | null = null; flag?: boolean; any: number | null | undefined = undefined; late?: number; constructor(w?: number) { this.width = w; } }
const numbers: (number | undefined)[] = [0, -0, 1, NaN, Infinity, undefined, 5e-324], nulls: (number | null)[] = [0, -0, 1, NaN, null], alls: (number | null | undefined)[] = [0, NaN, 2, null, undefined], flags: (boolean | undefined)[] = [true, false, undefined], threes: (boolean | null)[] = [true, false, null];
const target = { width: 1, height: 0 };
const bit = (b: boolean): string => (b ? "1" : "0");
for (const a of numbers) {
  const t = new Task(a), s: Slot = { w: a, h: null, deep: a, both: null };
  console.log("w", String(a), numbers.map((b) => { const o = new Task(b); return bit(t.width === o.width) + bit(s.w === o.width) + bit(s.w !== b) + bit(t.width === b); }).join(" "), bit(t.width === target.width), bit(s.w === target.width), bit(t.width === undefined), bit(t.late === t.width), bit(s.deep === a));
}
for (const a of nulls) { const t = new Task(); t.height = a; const s: Slot = { h: a, deep: a, both: null }; console.log("h", String(a), nulls.map((b) => { const o: Slot = { h: b, deep: null, both: null }; return bit(t.height === o.h) + bit(s.h === b) + bit(o.h !== t.height); }).join(" "), bit(t.height === target.height), bit(s.h === null)); }
for (const a of alls) { const t = new Task(); t.any = a; const s: Slot = { h: 1, deep: a, both: null }; console.log("any", String(a), alls.map((b) => { const o = new Task(); o.any = b; return bit(t.any === o.any) + bit(s.deep === o.any) + bit(s.deep !== b); }).join(" "), bit(t.any === undefined), bit(s.deep === null)); }
for (const a of flags) { const t = new Task(); t.flag = a; const s: Slot = { on: a, h: 1, deep: 1, both: null }; console.log("flag", String(a), flags.map((b) => { const o = new Task(); o.flag = b; return bit(t.flag === o.flag) + bit(s.on === b) + bit(s.on !== o.flag); }).join(" "), bit(t.flag === true), bit(s.on === false)); }
for (const a of threes) { const s: Slot = { h: 1, deep: 1, both: a }; console.log("both", String(a), threes.map((b) => { const o: Slot = { h: 1, deep: 1, both: b }; return bit(s.both === o.both) + bit(o.both !== a); }).join(" "), bit(s.both === null)); }
// The remembered value of a change check: nothing is written unless it moved.
class Watcher { private last: number | undefined; private seen: number | null = null; moves = 0; update(next: number, other: number | null): void { if (this.last === next && this.seen === other) return; this.last = next; this.seen = other; this.moves++; } }
const w = new Watcher(); for (const [a, b] of [[1, null], [1, null], [1, 0], [1, -0], [NaN, 0], [NaN, 0], [0, 0], [-0, 0], [2, null]] as [number, number | null][]) { w.update(a, b); console.log("watch", a, b, w.moves); }
const pick = (c: boolean, t: Task): boolean => (c ? t.width : t.late) === (c ? 1 : undefined); console.log(bit(pick(true, new Task(1))), bit(pick(true, new Task(2))), bit(pick(false, new Task(1))));
let reads = 0; const once = (t: Task): Task => { reads++; return t; }; const t1 = new Task(3); console.log(bit(once(t1).width === once(t1).width), reads);
const loose: any = new Task(4); loose.width = undefined; loose.any = null; loose.height = 7; console.log(bit((loose as Task).width === undefined), bit((loose as Task).any === null), loose.height);
// A private counter TypeScript types as a number, read through the check the front end adds: the stored bits, once.
{
  class Versioned { #version: number; #shown?: boolean; readonly parent: Versioned | null; constructor(parent: Versioned | null) { this.parent = parent; this.#version = 0; } bump(): void { this.#version++; } get version(): number { return this.#version + (this.parent?.version ?? 0); } show(on?: boolean): string { this.#shown = on; return this.#shown === undefined ? "unset" : this.#shown ? "on" : "off"; } get half(): number { return this.#version !== undefined ? this.#version / 2 : -1; } }
  const root = new Versioned(null), leaf = new Versioned(root);
  for (let i = 0; i < 3; i++) { root.bump(); if (i) leaf.bump(); }
  console.log(root.version, leaf.version, leaf.half, leaf.show(), leaf.show(true), leaf.show(false));
}
