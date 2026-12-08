interface Formula { readonly formula: string; readonly scale?: number }
type Effect =
  | { readonly type: "damage"; readonly amount: Formula; readonly school?: "fire" | "cold" }
  | { readonly type: "heal"; readonly amount: Formula }
  | { readonly type: "stun"; readonly by: number }
  | { readonly type: "interrupt" };
interface Ability { readonly id: string; readonly effects: readonly Effect[] }
type Modifier = { readonly kind: "add"; readonly effect: Effect } | { readonly kind: "scale"; readonly by: number };
interface Node { readonly id: string; readonly modifiers: readonly Modifier[] }
interface Tree { readonly id: number; readonly nodes: readonly Node[] }
const formula = (name: string, scale = 1): Formula => ({ formula: name, scale });
const base: readonly Ability[] = [
  { id: "kick", effects: [{ type: "damage", amount: formula("kick", 0.8) }, { type: "interrupt" }] },
  { id: "burn", effects: [{ type: "damage", amount: formula("burn"), school: "fire" }] },
];
const tree = {
  id: 1, nodes: [
    { id: "a", modifiers: [{ kind: "add", effect: { type: "heal", amount: { formula: "x", scale: 4 } } }] },
    { id: "b", modifiers: [{ kind: "scale", by: 2 }] },
    { id: "c", modifiers: [{ kind: "add", effect: { type: "damage", amount: { formula: "y", scale: 5 } } }] },
  ],
} as const satisfies Tree;
const halt = (by: number) => ({ type: "stun" as const, by });
const status = (): Effect => ({ type: "interrupt" });
const more = [
  { id: "cut", effects: [{ type: "damage", amount: formula("cut", 2) }, halt(2)] },
  { id: "cut2", effects: [{ type: "damage", amount: formula("cut", 2) }, status()] },
  { id: "cut3", effects: [{ type: "heal", amount: formula("cut", 2) }] },
] as const satisfies readonly Ability[];
const others: readonly Ability[] = [...base, ...more].map((a: Ability) => a);
const trees: Tree[] = [tree];
function look(effects: readonly Effect[]): string {
  const list = [...effects];
  for (let i = 0; i < list.length; i++) { const effect = list[i]!; if (effect.type === "damage" && effect.school) return effect.school; }
  return effects.some((e) => e.type === "heal") ? "heal" : "none";
}
for (const a of others) console.log(a.id, look(a.effects), JSON.stringify(a.effects));
for (const t of trees) for (const n of t.nodes) for (const m of n.modifiers) if (m.kind === "add") console.log(n.id, look([m.effect]), JSON.stringify(m));
