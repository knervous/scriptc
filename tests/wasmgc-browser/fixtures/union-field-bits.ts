// Optional numbers and booleans read from a value that several record shapes and classes can be: compared, defaulted, tested for undefined and null,
// copied into another such field, and at the values whose bits are special.
type Material = { kind: "plain"; version?: number; on?: boolean; size: number | null } | { kind: "named"; name: string; version?: number; on?: boolean; size: number | null } | { kind: "bare"; version?: number; on?: boolean; size: number | null };
class Lamp { version?: number; on?: boolean; size: number | null = null; constructor(version?: number, on?: boolean) { if (version !== undefined) this.version = version; if (on !== undefined) this.on = on; } }
class Beam extends Lamp { reach = 3; }
type Source = Lamp | { version?: number; on?: boolean; size: number | null; label: string };

const materials: Material[] = [
  { kind: "plain", version: 1, on: true, size: 0 }, { kind: "named", name: "n", on: false, size: null }, { kind: "bare", version: NaN, size: -0 },
  { kind: "plain", size: 5 }, { kind: "named", name: "m", version: -0, on: undefined, size: NaN }, { kind: "bare", version: 0, on: true, size: null },
];
const sources: Source[] = [new Lamp(), new Lamp(2, false), new Beam(0, true), { label: "a", version: 2, size: 1 }, { label: "b", on: true, size: null }, new Beam(NaN)];
const show = (v: number | boolean | string | null | undefined): string => Object.is(v, -0) ? "-0" : String(v);

let last: number | undefined = 1, changes = 0;
for (const m of materials) { const now = m.version; if (now !== last) { last = now; changes++; } }
console.log(changes, show(last));

function facts(v: Material | Source): string {
  return [v.version === undefined, v.version === 0, v.version === 2, v.version ?? -1, v.on === undefined, v.on === true, v.on === false, v.on ? "t" : "f", v.on ?? "none", v.size === null, v.size === 0, v.size ?? -9].map((x) => show(x)).join(" ");
}
for (const m of materials) console.log(m.kind, facts(m));
for (const s of sources) console.log("source", facts(s));

// One such field against another, and against a local that is one.
let same = 0, flags = 0;
for (const a of materials) for (const b of sources) { if (a.version === b.version) same++; if (a.on !== b.on) flags++; if (a.size === b.size) same += 100; }
console.log(same, flags);
const wanted: (boolean | undefined)[] = [true, undefined, false];
console.log(materials.map((m, i) => (m.on === wanted[i % 3] ? "=" : "!")).join(""), sources.map((s, i) => (s.version === [undefined, 2, 0][i % 3] ? "=" : "!")).join(""));

// Copied from one into another, kept, and passed on.
interface Kept { version?: number; on?: boolean; size: number | null }
const kept: Kept[] = [];
for (const m of materials) { const k: Kept = { size: m.size }; k.version = m.version; k.on = m.on; kept.push(k); }
for (const s of sources) kept.push({ version: s.version, on: s.on, size: s.size });
console.log(kept.map((k) => show(k.version) + "/" + show(k.on) + "/" + show(k.size)).join(" "));
const add = (n: number | undefined, by: number): number => (n === undefined ? by : n + by);
console.log(materials.map((m) => show(add(m.version, 1))).join(), sources.reduce((n, s) => n + (s.version || 0) + (s.on ? 10 : 0), 0));
const open: unknown[] = [materials[2]!.version, materials[3]!.version, materials[1]!.on, sources[4]!.size]; console.log(open.map((v) => typeof v).join());
