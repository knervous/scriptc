// @known-defect(engine,native,native-any): WasmGC has no copy of a record into one with an index signature whose fields differ; past that, the checked extraction of the asserted type throws at the other records
// @known-defect-expect: compile: keyed write to declared field source of another type
// A list of two record types asserted to hold one of them: the records of the other type that have what it requires are
// good ones to JavaScript. One that lacks a required field is not checked here.
type Proto = { id: string; source: string; radius: number; light?: { power: number }; metadata: Record<string, unknown> };
interface ProtoLike { id: string; source: string; radius?: number; metadata?: Record<string, unknown>; [key: string]: unknown }
interface Expansion<P extends ProtoLike> { list: Array<P | ProtoLike>; added: number }
function expand<P extends ProtoLike>(list: readonly P[], names: readonly string[]): Expansion<P> {
  const added = new Map<string, ProtoLike>();
  for (const name of names) {
    const made: ProtoLike = { id: name, source: `/${name}.glb`, radius: name.length, metadata: { made: true } };
    added.set(name, made);
  }
  const bright: ProtoLike = { id: "lamp", source: "/lamp.glb", radius: 9, metadata: {}, light: { power: 3 } };
  if (names.length > 1) added.set("lamp", bright);
  const out: Array<P | ProtoLike> = [...list.filter((p) => p.radius !== 0), ...added.values()];
  return { list: out, added: added.size };
}
const given: Proto[] = [
  { id: "a", source: "/a.glb", radius: 1, metadata: {} },
  { id: "b", source: "/b.glb", radius: 0, metadata: {} },
  { id: "c", source: "/c.glb", radius: 2, light: { power: 7 }, metadata: { n: 1 } },
];
for (const names of [[], ["oak"], ["pine", "birch"]]) {
  let list: readonly Proto[] = given;
  const expansion = expand(list, names);
  list = expansion.list as readonly Proto[];
  console.log(expansion.added, list.map((p) => `${p.id}:${p.radius + 1}:${p.light?.power ?? "-"}:${JSON.stringify(p.metadata)}`).join(" "));
}
export {};
