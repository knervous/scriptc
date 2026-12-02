// A spread of an element read from an array of record-union values, with an override (a UI renderer's instrument:
// `objects.map((object, index) => ({ ...object, relief: { ...face.primitives[n + index], material: ... } as
// ReliefPrimitive }))`). Same output as Node.
type Primitive = { kind: "box"; size: number; material: string } | { kind: "sphere"; radius: number; material: string };
function build(count: number): Primitive[] {
  const out: Primitive[] = [];
  for (let i = 0; i < count; i++) out.push(i % 2 ? { kind: "sphere", radius: i, material: "plain" } : { kind: "box", size: i, material: "plain" });
  return out;
}
const primitives = build(4);
const materials = ["gold", "glass", "ink", "chalk"];
const offset = 1;
const relief = [0, 1, 2].map((index) => ({ ...primitives[offset + index], material: materials[offset + index]! }) as Primitive);
const recoloured = primitives.slice(0, 2).map((entry, at) => ({ ...entry, material: materials[at]! })) as Primitive[];
console.log(recoloured.map((p) => `${p.kind}:${p.material}`).join(" "));
console.log(relief.map((p) => `${p.kind}:${p.kind === "box" ? p.size : p.radius}:${p.material}`).join(" "));
