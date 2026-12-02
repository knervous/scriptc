// A field one arm of a record union declares as `undefined` only (a UI renderer's mesh source: `{ url: string; data?:
// undefined } | { data: ArrayBuffer; url?: undefined }`, read as `if (source.data) return source.data; const url =
// source.url!`). Same output as Node.
type MeshSource = { url: string; mesh?: string; data?: undefined } | { data: ArrayBuffer; mesh?: string; url?: undefined };
async function bytesOf(source: MeshSource): Promise<string> {
  if (source.data) { await Promise.resolve(); return `inline ${source.data.byteLength}`; }
  const url = source.url!;
  return `fetch ${url}`;
}
interface MeshProfile { type: "mesh"; source?: MeshSource }
async function profileBytes(shape: MeshProfile): Promise<string> {
  const source = shape.source!;
  if (source.data) { await Promise.resolve(); return `profile inline ${source.data.byteLength}`; }
  return `profile fetch ${source.url!}`;
}
async function main() {
  console.log(await profileBytes({ type: "mesh", source: { data: new ArrayBuffer(4) } }));
  console.log(await profileBytes({ type: "mesh", source: { url: "/b.glb", mesh: "m" } }));
  console.log(await bytesOf({ data: new ArrayBuffer(12), mesh: "a" }));
  console.log(await bytesOf({ url: "/mesh.glb" }));
}
main();
