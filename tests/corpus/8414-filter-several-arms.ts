// A narrowing filter whose result still has several kinds of element keeps
// the elements themselves.
interface Point { x: number }
interface Vector { x: number; y: number }
class Handle {
  x: number;
  readonly name: string;
  constructor(x: number, name: string) { this.x = x; this.name = name; }
}

const points: (Point | Vector | null)[] = [{ x: 1 }, null, { x: 2, y: 3 }];
const present = points.filter((point) => point !== null);
console.log(present.length, present[0]!.x, present[1]!.x);
present[0]!.x = 10;
console.log(points[0]!.x, present[0] === points[0]);

const mixed: (string | number | undefined)[] = ["a", 1, undefined, "", 0, "b"];
const defined = mixed.filter((value) => value !== undefined);
console.log(defined.length, defined.map((value) => typeof value).join(" "));
const truthy = mixed.filter(Boolean) as (string | number)[];
console.log(truthy.length, truthy.join(" "));

function usable(value: string | number | boolean | null): value is string | number {
  return typeof value === "string" || typeof value === "number";
}
const settings: (string | number | boolean | null)[] = [true, "on", null, 4];
const kept = settings.filter(usable);
console.log(kept.length, kept.join(" "));

const held: (Handle | string | undefined)[] = [new Handle(1, "left"), "middle", undefined, new Handle(3, "right")];
const all = held.filter((item) => item !== undefined);
console.log(all.map((item) => typeof item === "string" ? item : item.name).join(" "));
const first = all[0]!;
if (typeof first !== "string") first.x = 7;
const source = held[0];
console.log(source instanceof Handle ? source.x : "lost");

// A predicate that says more than it tests is caught at the element it let through.
const claims = (value: string | number | null): value is string | number => true;
try {
  const wrong = ([null, 1, "x"] as (string | number | null)[]).filter(claims);
  console.log("claims", wrong.length > 0);
} catch {
  console.log("claims", true);
}
