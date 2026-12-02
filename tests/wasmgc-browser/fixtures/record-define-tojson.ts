// @native-only: hidden properties on compiled records are native dyn's (engine dyn keeps the defineProperty fence)
// A non-enumerable toJSON defined on a typed record (a UI renderer's instrument meshes: `withJson(result, json)` runs
// `Object.defineProperty(result, "toJSON", { value: () => json, enumerable: false })` so a scene key built with
// JSON.stringify carries a profile's id and bounds, not its vertex arrays). JSON.stringify calls it; Object.keys and a
// spread do not list it.
interface MeshProfile { type: "mesh"; id: string; positions: number[]; bounds: [number, number, number] }
const withJson = <T extends object>(result: T, json: object): T => {
  Object.defineProperty(result, "toJSON", { value: () => json, enumerable: false });
  return result;
};
function build(id: string, count: number): MeshProfile {
  const positions: number[] = [];
  for (let i = 0; i < count; i++) positions.push(i * 0.5);
  const bounds: [number, number, number] = [count, count / 2, 1];
  const result: MeshProfile = { type: "mesh", id, positions, bounds };
  return withJson(result, { type: "mesh", id, bounds });
}
const plain: MeshProfile = { type: "mesh", id: "plain", positions: [1, 2], bounds: [1, 1, 1] };
const profiles: Record<string, MeshProfile> = { knob: build("knob", 6), plain };
console.log(JSON.stringify([profiles, 3]));
console.log(JSON.stringify(profiles["knob"]), Object.keys(profiles["knob"]!).join(","));
const copy = { ...profiles["knob"]! };
console.log(JSON.stringify(copy).length > 60, profiles["knob"]!.positions.length);
