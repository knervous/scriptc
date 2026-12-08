// `as const satisfies T`: T only checks the literal. The value, and every literal inside it, has the literal's own type.
type Amount = { readonly by: string; readonly scale?: number };
type Effect =
  | { readonly type: "damage"; readonly amount: Amount; readonly school?: string }
  | { readonly type: "stop" }
  | { readonly type: "song"; readonly radius: number; readonly hostile?: boolean; readonly each: readonly Effect[] };
interface Skill {
  readonly id: string;
  readonly classes: readonly number[];
  readonly from: { readonly source: string; readonly needs?: readonly string[] };
  readonly castMs?: number;
  readonly effects: readonly Effect[];
}
const CLASSES = [8] as const;
const by = (name: string, scale: number) => ({ by: name, scale }) as const;
const song = (radius: number, hostile: boolean, each: readonly Effect[]) => ({ type: "song", radius, hostile, each }) as const;
const SKILLS = [
  { id: "note", classes: CLASSES, from: { source: "start" }, effects: [{ type: "damage", amount: by("direct", 0.5), school: "arcane" }, { type: "stop" }] },
  { id: "hearth", classes: CLASSES, from: { source: "quest", needs: ["verse"] }, castMs: 3000, effects: [song(12, false, [{ type: "stop" }])] },
] as const satisfies readonly Skill[];
const shared = { classes: CLASSES, from: { source: "aspect" } } as const;
const MORE = [
  { ...shared, id: "air", effects: [song(9, true, [{ type: "damage", amount: by("tick", 0.4) }])] },
  { ...shared, id: "hush", effects: [{ type: "stop" }] },
] as const satisfies readonly Skill[];
const all: readonly Skill[] = [...SKILLS, ...MORE];
for (const s of all) console.log(s.id, s.classes.length, s.from.source, s.from.needs?.[0], s.castMs, JSON.stringify(s.effects));
console.log(SKILLS[0].effects[1].type, SKILLS[1].castMs, MORE.length);

const nested = { limits: { low: 1, high: [4, 5] }, name: "n" } satisfies { limits: { low: number; high: number[]; step?: number }; name: string };
console.log(JSON.stringify(nested), nested.limits.high[1]);
