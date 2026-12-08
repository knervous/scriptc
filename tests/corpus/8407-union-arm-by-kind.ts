interface Formula { readonly formula: string; readonly scale?: number }
type Effect =
  | { readonly type: "damage"; readonly amount: Formula; readonly school?: "fire" | "cold" }
  | { readonly type: "heal"; readonly amount: Formula }
  | { readonly type: "interrupt" };
interface Ability { readonly id: string; readonly effects: readonly Effect[] }
const formula = (name: string, scale?: number): Formula => ({ formula: name, scale });
const base: readonly Ability[] = [
  { id: "kick", effects: [{ type: "damage", amount: formula("kick", 0.8) }, { type: "interrupt" }] },
  { id: "burn", effects: [{ type: "damage", amount: formula("burn"), school: "fire" }] },
];
const fixed = [
  { id: "strike", effects: [{ type: "damage", amount: { formula: "strike", scale: 1 } }] },
  { id: "mend", effects: [{ type: "heal", amount: { formula: "mend", scale: 2 } }] },
] as const satisfies readonly Ability[];
const paced = (a: Ability): Ability => a.id === "kick" ? { ...a, id: "paced" } : a;
const all: Ability[] = [...base, ...fixed].map(paced);
function look(a: Ability): string {
  const effects = [...a.effects];
  for (const effect of effects) if (effect.type === "damage") return `${effect.school ?? "plain"} ${effect.amount.formula} ${effect.amount.scale}`;
  return a.effects.some((e) => e.type === "heal") ? "heal" : "none";
}
for (const a of all) console.log(a.id, look(a), JSON.stringify(a.effects));
