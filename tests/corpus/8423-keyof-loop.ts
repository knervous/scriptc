// A generic that loops over a record's keys: the value read is any field's, and the write goes back to the field named.
interface Look { area?: string; arrow?: boolean; scale?: number; surface?: { noise: string; tiling: number }; tags?: string[] }
function compact<L extends object>(look: L): Partial<L> | null {
  const kept: Partial<L> = {};
  let any = false;
  for (const key of Object.keys(look) as (keyof L)[]) {
    const value = look[key];
    if (value === undefined || value === false) continue;
    kept[key] = value;
    any = true;
  }
  return any ? kept : null;
}
const surface = { noise: "fine", tiling: 2 };
const look: Look = { area: "cone", arrow: false, scale: 0, surface, tags: ["a", "b"] };
const kept = compact(look);
console.log(JSON.stringify(kept), kept?.surface === surface, kept?.tags === look.tags, compact<Look>({ arrow: false }));
console.log(JSON.stringify(compact({ id: 4, name: "n", on: true })));
function changed<T extends object>(a: T, b: T): string {
  let out = "";
  for (const key of Object.keys(a) as (keyof T)[]) if (a[key] !== b[key]) out += `${String(key)};`;
  return out;
}
console.log(changed({ id: 1, name: "a", at: surface }, { id: 2, name: "a", at: surface }), changed({ id: 1, at: { ...surface } }, { id: 1, at: surface }));
function assign<T extends object>(into: T, from: T, only: (keyof T)[]): T {
  for (const key of only) into[key] = from[key];
  return into;
}
console.log(JSON.stringify(assign({ id: 1, name: "a", on: false }, { id: 2, name: "b", on: true }, ["name", "on"])));
