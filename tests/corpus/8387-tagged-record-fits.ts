// A record several arms of a tagged union can take goes to the arm its own tag names, also inside tables built
// `as const satisfies T`.
type Change =
  | { readonly kind: "cooldown"; readonly id: string; readonly by: number }
  | { readonly kind: "damage"; readonly id?: string; readonly school?: string; readonly by: number }
  | { readonly kind: "healing"; readonly id?: string; readonly by: number }
  | { readonly kind: "song"; readonly slots?: number; readonly hold?: number };
interface Row { readonly name: string; readonly changes?: readonly Change[] }

const TABLE = {
  rows: [
    { name: "a", changes: [{ kind: "damage", by: 2 }] },
    { name: "b", changes: [{ kind: "healing", by: 3 }, { kind: "song" }] },
    { name: "c", changes: [{ kind: "cooldown", id: "x", by: 4 }, { kind: "song", slots: 1 }] },
    { name: "d", changes: [] },
    { name: "e" },
  ],
} as const satisfies { readonly rows: readonly Row[] };

function text(change: Change): string {
  switch (change.kind) {
    case "cooldown": return `cooldown ${change.id} ${change.by}`;
    case "damage": return `damage ${change.id ?? "all"} ${change.school ?? "any"} ${change.by}`;
    case "healing": return `healing ${change.id ?? "all"} ${change.by}`;
    case "song": return `song ${change.slots ?? 0} ${change.hold ?? 0}`;
  }
}

const ALL: { readonly rows: readonly Row[] }[] = [TABLE];
for (const { rows } of ALL)
  for (const row of rows) console.log(row.name, row.changes === undefined ? "none" : row.changes.map(text).join(", "));

const bare = { kind: "damage", by: 5 } as const;
const tune = { kind: "song" } as const;
console.log(text(bare), text(tune));
