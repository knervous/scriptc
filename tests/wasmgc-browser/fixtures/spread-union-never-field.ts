// @options: {"interfaceClassArms": true}
// A spread of a discriminated union with one field overridden by a value cast to an impossible intersection (a UI renderer's
// material update: `{ ...entry.value, scene: change as ReliefScene & StageScene }`, whose conflicting `format`
// literals make the cast never), passed where the whole union is expected. Each arm takes the value as its own field,
// including a field whose interface has two record layouts (interfaceClassArms: a scene built with and without its
// optional `kind`).
interface ReliefScene { format: "strata-scene"; version: 1 | 4; kind?: "relief"; primitives: string[] }
interface StageScene { format: "strata-stage"; version: 3; particles: number[] }
interface InstrumentScene { format: "strata-scene"; version: 4; kind: "instrument"; objects: string[] }
interface Policy { bounds: "layer" }
interface CustomMaterial extends Policy { kind: "custom"; parameters: Record<string, number> }
interface ReliefMaterial extends Policy { kind: "relief"; scene: ReliefScene }
interface StageMaterial extends Policy { kind: "stage"; scene: StageScene }
interface InstrumentMaterial extends Policy { kind: "instrument"; scene: InstrumentScene }
type MaterialDescriptor = CustomMaterial | ReliefMaterial | StageMaterial | InstrumentMaterial;
type SceneMaterial = ReliefMaterial | StageMaterial | InstrumentMaterial;
const isSceneMaterial = (value: MaterialDescriptor | undefined): value is SceneMaterial =>
  value?.kind === "relief" || value?.kind === "stage" || value?.kind === "instrument";
function validateMaterial(value: MaterialDescriptor): MaterialDescriptor {
  return value;
}
function describe(value: MaterialDescriptor): string {
  switch (value.kind) {
    case "custom": return `custom ${JSON.stringify(value.parameters)}`;
    case "relief": return `relief ${value.scene.version} ${value.scene.primitives.join("+")}`;
    case "stage": return `stage ${value.scene.particles.length}`;
    case "instrument": return `instrument ${value.scene.objects.join("+")}`;
  }
}
function handle(initial: MaterialDescriptor) {
  const entry = { value: initial };
  return {
    update: (change: Record<string, number> | ReliefScene | StageScene | InstrumentScene) => {
      entry.value = validateMaterial(isSceneMaterial(entry.value)
        ? { ...entry.value, scene: change as ReliefScene & StageScene }
        : { ...entry.value, parameters: change as Record<string, number> });
    },
    state: () => describe(entry.value),
  };
}
const relief = handle({ bounds: "layer", kind: "relief", scene: { format: "strata-scene", version: 1, primitives: ["a"] } });
relief.update({ format: "strata-scene", version: 4, kind: "relief", primitives: ["a", "b"] });
const plain = handle({ bounds: "layer", kind: "relief", scene: { format: "strata-scene", version: 1, kind: "relief", primitives: [] } });
plain.update({ format: "strata-scene", version: 1, primitives: ["c"] });
const stage = handle({ bounds: "layer", kind: "stage", scene: { format: "strata-stage", version: 3, particles: [] } });
stage.update({ format: "strata-stage", version: 3, particles: [1, 2, 3] });
const instrument = handle({ bounds: "layer", kind: "instrument", scene: { format: "strata-scene", version: 4, kind: "instrument", objects: [] } });
instrument.update({ format: "strata-scene", version: 4, kind: "instrument", objects: ["knob", "fader"] });
const custom = handle({ bounds: "layer", kind: "custom", parameters: { glow: 1 } });
custom.update({ glow: 2, edge: 0.5 });
console.log([relief, plain, stage, instrument, custom].map((h) => h.state()).join(" | "));
