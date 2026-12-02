// Replacing each effect's parameters in a chain of discriminated descriptors (a UI renderer's effect handle update:
// `validateEffects(values.map((value, index) => ({ ...value, parameters: parameters[index]! }) as EffectDescriptor))`,
// then `values[index]!.parameters = value.parameters` for each validated copy): the spread keeps each descriptor's own
// variant with the new parameters, and the write lands in the variant the element holds.
interface EffectTime { seconds: number; playing: boolean }
interface EffectPolicy { bounds: "layer"; time: EffectTime }
type EffectDescriptor =
  | (EffectPolicy & { kind: "ripple"; parameters: { amplitude: number } })
  | (EffectPolicy & { kind: "dissolve"; parameters: { amount: number; speed: number } })
  | (EffectPolicy & { kind: "custom"; definition: string; parameters: Record<string, number> });
function validateEffects(values: readonly EffectDescriptor[]): EffectDescriptor[] {
  if (values.length < 1 || values.length > 3) throw new Error("Effect chain requires 1..3 operations");
  return values.slice();
}
function describe(value: EffectDescriptor): string {
  switch (value.kind) {
    case "ripple": return `ripple ${value.parameters.amplitude}`;
    case "dissolve": return `dissolve ${value.parameters.amount}/${value.parameters.speed}`;
    case "custom": return `${value.definition} ${JSON.stringify(value.parameters)}`;
  }
}
const time: EffectTime = { seconds: 0, playing: true };
const values: EffectDescriptor[] = [
  { bounds: "layer", time, kind: "ripple", parameters: { amplitude: 4 } },
  { bounds: "layer", time, kind: "dissolve", parameters: { amount: 0.5, speed: 2 } },
  { bounds: "layer", time, kind: "custom", definition: "glow", parameters: { strength: 1 } },
];
const original = values[0]!;
function update(parameters: readonly Record<string, number>[]): void {
  if (!Array.isArray(parameters) || parameters.length !== values.length) throw new Error("one parameter set per operation");
  const next = validateEffects(values.map((value, index) => ({ ...value, parameters: parameters[index]! }) as EffectDescriptor));
  next.forEach((value, index) => { values[index]!.parameters = value.parameters; });
}
update([{ amplitude: 20 }, { amount: 0.25, speed: 1 }, { strength: 3, radius: 2 }]);
console.log(values.map(describe).join(" | "), values[0] === original);
