// Array predicates whose callback returns a value tested for truthiness, not a boolean (a UI renderer's runtime:
// `[...registry.values()].some(layer => layer.origin && layer.origin !== "top-left")` with `origin` a record, a string
// or undefined). Same output as Node.
type Origin = { x: number; y: number } | "top-left" | "center" | undefined;
interface Layer { id: string; origin?: Origin; weight?: number }
const layers: Layer[] = [{ id: "a" }, { id: "b", origin: "top-left" }, { id: "c", origin: { x: 0.5, y: 0.5 }, weight: 0 }];
console.log(layers.some((layer) => layer.origin && layer.origin !== "top-left"));
console.log(layers.slice(0, 2).some((layer) => layer.origin && layer.origin !== "top-left"));
console.log(layers.filter((layer) => layer.origin && layer.origin !== "top-left").map((l) => l.id).join(","));
console.log(layers.find((layer) => layer.weight ?? layer.origin)?.id, layers.every((layer) => layer.id && layer.id.length));
