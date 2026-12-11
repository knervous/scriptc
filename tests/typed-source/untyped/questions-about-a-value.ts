// `typeof e2.AXIS`, `(<Diff>thing).getType()` in a type guard, `let result = cache.get(key)!` and lists of instances for an interface.
export {};
interface Webkit { wheelDelta: number; x: number }
interface Gecko { AXIS: number; VERTICAL: number; axis: number; detail: number }
class Wheel { deltaY: number; constructor(deltaY: number) { this.deltaY = deltaY; } }
function delta(event: any): string {
  if (!event) return "none";
  const e1 = event as any as Webkit, e2 = event as any as Gecko;
  if (typeof e1.wheelDelta !== "undefined") return `webkit ${e1.wheelDelta}`;
  if (typeof e2.VERTICAL !== "undefined" && e2.axis === e2.VERTICAL) return `gecko ${-e2.detail / 3}`;
  return `plain ${event.deltaY}`;
}
console.log(delta(new Wheel(3)), delta({ deltaY: 1, wheelDelta: 120 } as any), delta({ VERTICAL: 2, axis: 2, detail: 6 } as any), delta(null));

interface Editor { getType(): string }
interface Diff extends Editor { modified(): string }
class Code implements Editor { getType(): string { return "code"; } }
class Both implements Diff { getType(): string { return "diff"; } modified(): string { return "right"; } }
function isDiff(thing: unknown): thing is Diff {
  return thing && typeof (thing as Diff).getType === "function" ? (thing as Diff).getType() === "diff" : false;
}
for (const editor of [new Code(), new Both(), 4, null, {}] as unknown[]) console.log(isDiff(editor) ? editor.modified() : "no");

class Classifier { name: string; constructor(name: string) { this.name = name; } }
const cache = new Map<string, Classifier>();
function classifier(key: string): Classifier {
  let result = cache.get(key)!;
  if (!result) { result = new Classifier(key); cache.set(key, result); }
  return result;
}
console.log(classifier("a") === classifier("a"), classifier("b").name);

interface LineRange { start: number; end: number }
class Range implements LineRange { start: number; end: number; constructor(start: number, end: number) { this.start = start; this.end = end; } }
class Region { private readonly at: number; constructor(at: number) { this.at = at; } get start(): number { return this.at; } get end(): number { return this.at + 1; } }
class View { lines = 0; set(ranges: readonly LineRange[]): number { for (const range of ranges) this.lines += range.end - range.start; return this.lines; } }
const one: LineRange = new Region(4), view = new View();
console.log(one.end, view.set([new Range(1, 5), new Range(6, 8)].filter((range) => range.start > 0)), view.set([new Region(2)]), view.set([{ start: 0, end: 9 }]));
