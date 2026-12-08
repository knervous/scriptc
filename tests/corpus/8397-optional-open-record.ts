// A record that may be absent, given to a parameter whose type has an index signature.
interface Like { id: string; source: string; boundsRadius?: number; metadata?: unknown; [key: string]: unknown }
interface Light { color: [number, number, number]; tags: string[]; flicker?: { amplitude: number } }
type Proto = { id: string; source: string; boundsRadius: number; metadata: unknown; light?: Light | { range: number }; audio?: { offset: [number, number, number] } };
function kitOf(p: Like | undefined): string { return p ? `${p.id} ${(p.metadata as { kit?: string } | undefined)?.kit ?? "plain"} ${JSON.stringify(p.light)}` : "none"; }
const rows: Proto[] = [
  { id: "a", source: "s", boundsRadius: 1, metadata: { kit: "oak" } },
  { id: "b", source: "s", boundsRadius: 2, metadata: undefined, light: { range: 3 } },
];
const byId = new Map(rows.map((row) => [row.id, row]));
const found = (id: string): Proto | undefined => byId.get(id);
for (const id of ["a", "b", "c"]) console.log(kitOf(found(id)));
console.log(kitOf(found("b") as Like | undefined), kitOf(rows.find((row) => row.boundsRadius > 5)));
