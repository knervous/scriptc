// `{ ...byId.get(id), ...asset }`: the stored value may be absent, and the later spread defines every required field.
// The later value may come from a slot that holds several record layouts.
interface Asset { id: string; radius: number; kind: "made" | "found"; zones?: string[]; note?: string; origin?: Record<string, unknown> }
interface Inspected extends Asset { faces: number }

const made: Asset[] = [{ id: "a", radius: 1, kind: "made", note: "first" }, { id: "b", radius: 2, kind: "made", zones: ["x"] }];
const inspected: Inspected[] = [{ id: "a", radius: 5, kind: "found", faces: 12, origin: { by: "hand" } }];
const imported = (row: { id: string; size: number }): Asset => ({ id: row.id, radius: row.size, kind: "found" });

const byId = new Map<string, Asset>();
for (const asset of [...made, ...[{ id: "b", size: 9 }, { id: "c", size: 3 }].map((row) => imported(row))]) byId.set(asset.id, { ...byId.get(asset.id), ...asset });
console.log([...byId.values()].map((a) => `${a.id} ${a.radius} ${a.kind} ${a.zones?.join() ?? "-"} ${a.note ?? "-"}`).join("; "));

for (const asset of [...made, ...inspected]) byId.set(asset.id, { ...byId.get(asset.id), ...asset });
console.log([...byId.values()].map((a) => `${a.id} ${a.radius} ${a.kind} ${a.zones?.join() ?? "-"} ${a.note ?? "-"} ${String(a.origin?.by)}`).join("; "));

const pick = (wide: boolean): Asset | Inspected => wide ? inspected[0]! : made[1]!;
for (const wide of [true, false]) {
  const later = pick(wide);
  const stored = byId.get("zzz");
  const merged: Asset = { ...stored, ...later };
  console.log(merged.id, merged.radius, merged.kind);
}
