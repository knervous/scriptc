// A nested function whose inferred result is an optional record of optional generic-interface members, passed as a
// value to map (a UI renderer: `next.map(customOf)` with `customOf(layer)` answering `PassShaders | undefined`).
// Same output as Node.
interface ParameterRange { readonly min: number; readonly max: number }
interface ApplicationEffect<P extends string = string> {
  readonly name: string;
  readonly parameters: Readonly<Record<P, ParameterRange>>;
  readonly geometry: "color" | "displacement";
}
interface PassShaders { readonly effect?: ApplicationEffect; readonly displacement?: ApplicationEffect; readonly material?: ApplicationEffect; readonly relief: boolean }
function passShaders(effect?: ApplicationEffect, material?: ApplicationEffect | "relief", displacement?: ApplicationEffect): PassShaders | undefined {
  if (!effect && !material && !displacement) return undefined;
  return Object.freeze({ effect, displacement, material: material === "relief" ? undefined : material, relief: material === "relief" });
}
interface Layer { readonly id: string; readonly effects?: () => readonly ApplicationEffect[] | undefined; readonly material?: () => { definition?: ApplicationEffect } | "scene" | undefined }
function createRenderer(layers: readonly Layer[]) {
  const customDefinition = (effects: readonly ApplicationEffect[] | undefined, geometry: "color" | "displacement") => effects?.find((e) => e.geometry === geometry);
  function customOf(layer: Layer) {
    const material = layer.material?.();
    return passShaders(customDefinition(layer.effects?.(), "color"), material === "scene" ? "relief" : material?.definition, customDefinition(layer.effects?.(), "displacement"));
  }
  return layers.map(customOf);
}
const glow: ApplicationEffect<"amount"> = { name: "glow", parameters: { amount: { min: 0, max: 1 } }, geometry: "color" };
const custom = createRenderer([{ id: "a" }, { id: "b", effects: () => [glow] }, { id: "c", material: () => "scene" }]);
console.log(custom.map((c) => (c ? `${c.effect?.name ?? "-"}:${c.relief}` : "none")).join(" "));
