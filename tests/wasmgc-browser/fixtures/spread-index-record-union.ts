// A spread of a union of record types where one arm is an index record of numbers and the others are closed records
// of numbers (a UI renderer's effect descriptors: `{ ...value.parameters }` in its runtime state snapshot). The copy
// holds each source's own fields.
type Effect =
  | { kind: "ripple"; parameters: { amplitude: number } }
  | { kind: "chromatic"; parameters: { displacement: number } }
  | { kind: "dissolve"; parameters: { amount: number; speed: number } }
  | { kind: "custom"; name: string; parameters: Record<string, number> };
function snapshot(values: readonly Effect[]) {
  return values.map((value) => ({ kind: value.kind, parameters: { ...value.parameters } }));
}
const values: Effect[] = [
  { kind: "ripple", parameters: { amplitude: 4 } },
  { kind: "dissolve", parameters: { amount: 0.5, speed: 2 } },
  { kind: "custom", name: "glow", parameters: { strength: 3, radius: 1.5 } },
];
const snap = snapshot(values);
const first = values[0]!;
if (first.kind === "ripple") first.parameters.amplitude = 9;
console.log(first.kind === "ripple" ? first.parameters.amplitude : -1);
for (const s of snap) console.log(s.kind, JSON.stringify(s.parameters), Object.keys(s.parameters).length);
