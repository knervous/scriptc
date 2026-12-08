// @native-only: the engine model refuses comparisons of such values at compile time
// `op=` and `++` on typed members with an `any` operand, and on `any` members, compute as JavaScript does.
class Point { x = 1; name = "p"; tag: any = 1; static made = 1; #w = 1; get w(): number { return this.#w; } set w(v: number) { this.#w = v; } }
const p = new Point(), n: any = 3, list = [1, 2], bytes = new Float32Array(2), rec = { v: 1 }, counts: Record<string, number> = { a: 1 }, loose: any[] = [1];
p.x += n; p.x *= n; p.x -= 2; p.x |= n; p.name += n; p.w += n; Point.made += n; Point.made <<= n;
list[1]! += n; list[0]! |= n; bytes[0]! += n; bytes[0]! *= n; rec.v += n; counts["a"]! += n;
console.log(p.x, p.name, p.w, Point.made, list.join(), bytes[0], rec.v, counts["a"]);
p.tag += 2; p.tag *= n; p.tag++; loose[0] += 2; loose[0] -= n; loose[0]++;
let free: any = 1; free += 2; free++; --free; free |= 4;
console.log(p.tag, loose[0], free, (p.x += n) + 1, JSON.stringify({ v: (rec.v -= JSON.parse("2")) }));
const nothing: any = undefined;
p.x -= nothing;
console.log(Number.isNaN(p.x));
