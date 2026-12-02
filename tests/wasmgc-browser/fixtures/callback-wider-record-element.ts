// An array method's callback declared over a narrower record than the array's elements (a UI renderer:
// `next.map(customOf)` with `next: Layer[]`, `type Layer = EnrolledLayer & { extent; texture }`, and
// `customOf(layer: EnrolledLayer)`): each element passes as the narrower record. Same output as Node.
interface EnrolledLayer { id: string; opacity(): number; effects?(): readonly string[] }
type Layer = EnrolledLayer & { extent: { width: number; height: number }; slot: number };
function createRenderer(specs: readonly EnrolledLayer[]) {
  function customOf(layer: EnrolledLayer): string | undefined {
    const effects = layer.effects?.();
    return effects?.length ? `${layer.id}:${effects.join("+")}@${layer.opacity()}` : undefined;
  }
  const next: Layer[] = specs.map((spec, index) => ({ ...spec, extent: { width: 10 * index, height: 5 }, slot: index }));
  const custom = next.map(customOf);
  const some = next.some((layer) => layer.slot > 0) && next.filter(customOf).length;
  return [custom.map((c) => c ?? "-").join(" "), some, next.find(customOf)?.slot].join(" | ");
}
console.log(createRenderer([
  { id: "a", opacity: () => 1 },
  { id: "b", opacity: () => 0.5, effects: () => ["glow", "ripple"] },
]));
