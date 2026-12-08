// Optional chains over values whose type has no typed lowering.
interface D { dispose(): string; name?: string; kids?: D[]; make?: (n: number) => { v: number } }
class A implements D { count = 0; name = "a"; dispose(): string { this.count++; return "A" + this.count; } make(n: number) { return { v: n + this.count }; } }
class B implements D { dispose(): string { return "B"; } }
const trace: string[] = [];
const arg = (n: number): number => { trace.push("arg" + n); return n; };
function end<T>(x: T): string { return (x as unknown as D | undefined)?.dispose() ?? "none"; }
class Box<T extends D> { value: T | undefined; constructor(v?: T) { this.value = v; }
  clear(): string { const r = this.value?.dispose(); this.value = undefined; return r ?? "empty"; }
  made(n: number): number { return this.value?.make?.(arg(n)).v ?? -1; }
  first(): string { return this.value?.kids?.[0]?.name ?? "no kid"; }
  len(): number | undefined { return this.value?.name?.length; } }
const a = new A(), boxes: Box<D>[] = [new Box<D>(a), new Box<D>(new B()), new Box<D>(), new Box<D>({ dispose: () => "lit", name: "lit", kids: [a] })];
console.log(boxes.map((b) => b.made(1)).join(), trace.join());
console.log(boxes.map((b) => b.first()).join(), boxes.map((b) => b.len()).join());
console.log(boxes.map((b) => b.clear()).join(), boxes.map((b) => b.clear()).join(), a.count);
console.log(end(a), end(undefined), end(new B()));
let un: string | { m(x: number): number } | undefined = undefined as any;
const pick = (k: number): any => k === 0 ? null : { m(x: number) { return this.z + x; }, z: 3 };
for (const k of [0, 1]) console.log(pick(k)?.m(arg(k)), pick(k)?.["m"](2), pick(k)?.z, pick(k)?.q?.r.s.t());
console.log(un?.toString(), trace.length);
