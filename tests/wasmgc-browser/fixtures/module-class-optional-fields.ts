// The optional number and boolean fields of classes from another module: written, defaulted, swapped, read by a base class, an
// interface, untyped code, reflection and JSON.
import { Ball, Body, describe, heavier, Pool } from "./module-class-optional-fields-helper.ts";
const a = new Body(1, 2), b = new Ball(2), c = new Ball(3, 0), all: Body[] = [a, b, c];
a.vx = 3; c.vx = -1; c.mass = 4; b.mass = null; b.spin = NaN; c.radius = null;
for (let i = 0; i < 3; i++) { for (const o of all) o.step(0.5); console.log(all.map(describe).join(" ")); }
c.hit(a); b.hit(c); console.log(all.map(describe).join(" "), heavier(c, a), heavier(a, b), heavier(b, b));
a.x = null; a.vx = undefined; a.asleep = false; a.mass = -0; console.log(describe(a), Object.is(a.mass, -0), a.x === null, a.vx === undefined, a.x ?? -1);
const pool = new Pool<number>(); pool.take(); pool.item = 7; console.log(pool.take(), pool.used, pool.item, new Pool<string>().item, new Pool<string>().used);
console.log(JSON.stringify(all), Object.keys(b).join(), JSON.stringify(Object.entries(a)), JSON.stringify({ ...a }));
const loose: any = b; loose.vx = 9; loose.radius = null; loose.spin = undefined; loose["mass"] = 2.5; console.log(describe(b), loose.x, loose.vx + 1, "spin" in loose, typeof loose.mass, loose.radius);
class Local extends Ball { extra: number | null = null; grow(): void { this.extra = (this.extra ?? this.radius ?? 1) * 2; } } const l = new Local(9); l.radius = 4; l.grow(); l.grow(); console.log(describe(l), l.extra);
const copy = Object.assign(new Ball(5), { x: 1, vx: undefined, radius: 8 }); console.log(describe(copy)); const fields = (o: Body): string => { const { x, vx, mass } = o; return `${x} ${vx} ${mass}`; }; console.log(fields(c), fields(b));
let total = 0; for (const o of all) total += (o.x ?? 10) + (o.vx ?? 100); console.log(total, all.filter((o) => o.vx !== undefined).length, all.findIndex((o) => o.x === null));
// A class expression and an error extending such classes: an inherited field is stored one way in the whole family.
const Heavy = class extends Ball { extra: number | null = null; load(n: number): this { this.extra = n; this.mass = (this.mass ?? 0) + n; return this; } };
const h = new Heavy(20, 6).load(5).load(2); h.vx = 1; h.step(1); console.log(describe(h), h.extra, heavier(h, a));
class Failure extends Error { code: number | undefined; at: number | null = null; constructor(message: string, code?: number) { super(message); this.code = code; } }
for (const f of [new Failure("one", 1), new Failure("two")]) { f.at = f.code ?? null; console.log(f.message, f.code, f.at, f instanceof Error); }
