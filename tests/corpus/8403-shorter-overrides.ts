// An override with fewer parameters than the method it overrides, called through the base class and directly.
class W { n = 5; }
class Base { hp = 3; update(dt: number, w: W, tag?: string): number { return dt * w.n + (tag ? 100 : 0); } hit(n: number, why: string, hard: boolean): string { return `${n}${why}${hard}`; } }
class Rock extends Base { override update(): number { return -1; } override hit(): string { return "rock"; } }
class Half extends Base { override update(dt: number): number { return dt + super.update(dt, new W()); } override hit(n: number): string { return `h${n}${super.hit(n, "w", true)}`; } }
class Deep extends Half { override hit(n: number): string { return super.hit(n + 1) + "d"; } }
class Tag extends Base { override update(dt: number, w: W): number { return dt + w.n; } } class TT extends Tag { override update(dt: number, w: W, tag?: string): number { return tag === undefined ? 1 : 2; } }
const all: Base[] = [new Base(), new Rock(), new Half(), new Deep(), new Tag(), new TT()]; const w = new W();
console.log(all.map((b) => b.update(2, w, "t")).join(), all.map((b) => b.update(2, w)).join(), all.map((b) => b.hit(1, "y", false)).join());
const t: Tag = new TT(), h: Half = new Deep(); console.log(t.update(1, w), h.hit(4), new Rock().hit());
