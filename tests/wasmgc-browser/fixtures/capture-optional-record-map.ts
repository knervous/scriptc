// A possibly-missing record read from a string-keyed table, captured as `emissive!` inside a callback (a UI renderer's
// instrument post: `const emissive = scene.materials[part.material]?.emissive; ... linear(emissive!.colour ??
// "#ffffff").map(value => Math.min(1, value * emissive!.strength!))`). Same output as Node.
interface Recipe { emissive?: { strength?: number; colour?: string } }
interface Scene { materials: Record<string, Recipe>; emitters?: { strength: number; colour: [number, number, number] }[] }
const linear = (hex: string): [number, number, number] => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
function partGlow(scene: Scene, part: { material: string; emitter?: number }): string {
  if (part.emitter === undefined) return "none";
  const emitter = scene.emitters?.[part.emitter];
  const emissive = scene.materials[part.material]?.emissive;
  const colour: [number, number, number] = (emissive?.strength ?? 0) > 0
    ? linear(emissive!.colour ?? "#ffffff").map((value) => Math.min(1, value * emissive!.strength!)) as [number, number, number]
    : emitter ? emitter.colour.map((value) => Math.min(1, Math.max(0, value))) as [number, number, number] : [0, 0, 0];
  return colour.map((c) => c.toFixed(2)).join(",");
}
const scene: Scene = { materials: { glow: { emissive: { strength: 0.5, colour: "#ff8000" } }, dull: {} }, emitters: [{ strength: 1, colour: [2, 0.5, -1] }] };
console.log(partGlow(scene, { material: "glow", emitter: 0 }), partGlow(scene, { material: "dull", emitter: 0 }), partGlow(scene, { material: "x" }));
