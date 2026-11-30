// A page ArrayBuffer's typed array detached under untyped code (dyn-typed-array-detached.ts).
var F32 = Float32Array;
export function detach() {
  const page = globalThis.auditFloats();
  const before = [page.length, page[1]].join(" ");
  const moved = structuredClone(page.buffer, { transfer: [page.buffer] });
  return [before, page.length, page.byteLength, page[0], moved.byteLength, new F32(moved)[1]].join(" ");
}
export function copyThenDetach(a) {
  const page = globalThis.auditFloats(), copy = new F32(page);
  structuredClone(page.buffer, { transfer: [page.buffer] });
  a.set(copy);
  return [a[0], a[1], copy.length, page.length].join(" ");
}
