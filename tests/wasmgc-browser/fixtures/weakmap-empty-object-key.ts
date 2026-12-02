// @native-only: the key keeps its identity only as a native dyn reference (engine dyn copies the array; the empty-object join keeps its fence there)
// A WeakMap key chosen between an empty-object sentinel and an array (a UI renderer's layer guards: `const key = protect
// === "extent" ? extentKey : protect`, where `extentKey = {}`, so the checker reduces the key's type to `{}`), cached
// per key identity in a `WeakMap<object, Guard>`.
type Box = [number, number, number, number];
type ProtectedRects = Box[] | "extent";
interface Face { id: string }
interface Guard { extent: boolean; cells: number }
const guards = new WeakMap<Face, WeakMap<object, Guard>>();
const extentKey = {};
let computed = 0;
function layerGuard(face: Face, protect: ProtectedRects | undefined): Guard | null {
  if (protect === undefined) return null;
  const key = protect === "extent" ? extentKey : protect;
  let byFace = guards.get(face);
  if (!byFace) { byFace = new WeakMap(); guards.set(face, byFace); }
  const cached = byFace.get(key);
  if (cached) return cached;
  computed++;
  const result: Guard = protect === "extent" ? { extent: true, cells: 16 } : { extent: false, cells: protect.length };
  byFace.set(key, result);
  return result;
}
const face: Face = { id: "knob" };
const rects: Box[] = [[0, 0, 10, 10], [5, 5, 2, 2]];
const a = layerGuard(face, "extent"), b = layerGuard(face, "extent");
const c = layerGuard(face, rects), d = layerGuard(face, rects), e = layerGuard(face, [[1, 1, 1, 1]]);
console.log(a === b, c === d, c === e, a?.cells, c?.cells, e?.cells, computed);
