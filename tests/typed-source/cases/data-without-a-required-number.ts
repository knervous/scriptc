// Data that lacks a number its type requires: the program reads undefined there, as in JavaScript.
interface Shape { id: string; radius: number; at: { x: number; y: number } }
interface Doc { shapes: Shape[]; scale: number }
const doc = JSON.parse(`{"shapes":[{"id":"a","radius":2,"at":{"x":1,"y":2}},{"id":"b","at":{"x":3}}]}`) as Doc;

function check(s: Shape): string {
  if (!Number.isFinite(s.radius) || s.radius <= 0) throw new Error(`${s.id} has an invalid radius (${s.radius})`);
  return `${s.id} ${s.radius}`;
}
for (const s of doc.shapes) {
  try { console.log(check(s)); } catch (e) { console.log((e as Error).message); }
}
const b = doc.shapes[1]!;
console.log(typeof b.radius, b.radius === undefined, b.radius == null, b.radius ?? 7, b.radius || 8, b.radius ? "set" : "unset");
console.log(b.radius + 1, b.at.x + b.at.y, Math.max(b.at.y, 1), b.at.y | 0, b.radius < 1, b.radius >= 1, b.radius === b.at.y, String(b.at.y));
console.log(doc.scale ?? 1, (doc.scale ?? 1) * 4, doc.scale !== undefined);
console.log(JSON.stringify(doc), JSON.stringify({ ...b, id: "c" }), JSON.stringify(b.at));

// Copies keep it undefined, and it can be filled in.
const copy: Shape = { ...b };
console.log(copy.radius === undefined, [b.radius, 3].length);
copy.radius ??= 5;
b.at.y = 9;
console.log(copy.radius, b.radius === undefined, JSON.stringify(b.at));
const sizes = new Map(doc.shapes.map((s) => [s.id, s.radius]));
console.log(sizes.get("a"), sizes.get("b"), sizes.has("b"), sizes.size);
const { radius = 6 } = b;
console.log(radius, ((r = 4) => r)(b.radius));

// There is no key: not for typed code, not in copies, and not for untyped code.
console.log(Object.keys(b).join(), "radius" in b, "radius" in doc.shapes[0]!, Object.hasOwn(b, "radius"), Object.entries(b).length, Object.values(b).length);
for (const key in b) console.log(key);
const { id, ...rest } = b, base: Shape = { id: "base", radius: 7, at: { x: 0, y: 0 } };
console.log(id, Object.keys(rest).join(), JSON.stringify({ ...base, ...b }), JSON.stringify(Object.assign({ ...base }, b)));
const open: any = b;
console.log("radius" in open, Object.keys(open).join(), Object.keys({ ...open, id: "d" }).join(), "y" in (b.at as any), JSON.stringify(structuredClone(open)));

const full: Shape = { id: "full", radius: 1, at: { x: 1, y: 1 } }, loose: any = full;
delete loose.radius;
console.log(full.radius, "radius" in full, Object.keys(full).join(), JSON.stringify(full), "radius" in loose, Object.keys(loose).join(), JSON.stringify(loose));

// A value of another kind still doesn't fit, and a union's members are told apart by the numbers they require.
interface Circle { r: number; name: string }
interface Box { w: number; name: string }
const parts = JSON.parse(`[{"r":1,"name":"c"},{"w":2,"name":"b"}]`) as (Circle | Box)[];
console.log(parts.map((p) => ("r" in p ? `circle ${p.r}` : `box ${p.w}`)).join(", "));

// A literal behind an assertion may lack one too.
interface Spawn { id: string; size: number; level: number; tint?: string; at: { x: number } }
function spawn(s: Spawn): string { return `${s.id} ${s.size} ${s.level} ${s.level === undefined} ${(s.level ?? 1) + 1} ${s.at.x} ${JSON.stringify(s)}`; }
const at = { x: 4 };
console.log(spawn({ id: "never", size: 2, at } as never));
console.log(spawn({ id: "unknown", size: 2, at } as unknown as Spawn));
console.log(spawn({ id: "plain", at } as Spawn));
const kept = { id: "kept", size: 1, at } as Spawn;
kept.level = 3;
at.x = 5;
console.log(kept.id, kept.size, kept.level, kept.at.x);

// So may a value that has its own type already.
const made = { id: "made", size: 2, at, extra: true };
console.log(spawn(made as never).replace(',"extra":true', ""), spawn({ id: "still whole", size: 1, level: 2, at }));
const row = { id: "row", at }, asSpawn = row as Spawn;
console.log(asSpawn.id, asSpawn.size, asSpawn.level ?? "no level", "level" in asSpawn, asSpawn.at === at, Object.keys(asSpawn).join());
(globalThis as any).pageKept = asSpawn.level;
console.log(typeof (globalThis as any).pageKept);
class Pool { static async place(_: unknown, s: Spawn, scale = 1): Promise<number> { return (s.level ?? 10) * scale + s.at.x; } }
Pool.place(undefined as never, made as never, 2).then((n) => console.log("placed", n));

// Arithmetic that leaves a number as it is still makes undefined a NaN.
const times = b.radius * 1;
for (const v of [b.radius * 1, 1 * b.radius, b.radius / 1, b.radius - 0, b.radius + -0, +b.radius, -(-b.radius), Number(b.radius), times])
  console.log(JSON.stringify({ v }), v === undefined, v !== v);
console.log(JSON.stringify({ v: b.radius * 1 }), JSON.stringify({ v: b.radius / 1 }), JSON.stringify({ v: b.radius - 0 }), JSON.stringify({ v: +b.radius }), JSON.stringify({ v: -(-b.radius) }), JSON.stringify({ v: Number(b.radius) }), (b.radius * 1) === undefined);
console.log(JSON.stringify({ v: Math.max(b.radius), w: Math.min(b.radius, b.radius), x: Math.abs(b.radius), y: Math.trunc(b.radius), z: b.radius ** 1 }));
