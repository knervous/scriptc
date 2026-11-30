import { blobAfterWrites, detached, mappedRange, roundTrip, scenario } from "pagebufs";
export function run(): void {
  console.log(scenario(Uint8Array));
}
export async function blob(): Promise<void> {
  console.log(await blobAfterWrites(Uint8Array));
}
export function mapped(): void {
  console.log(mappedRange(Uint8Array));
}
/** Typed code's view of the buffer it is handed: the bytes' sum, then a write. */
function mark(b: ArrayBuffer): number {
  const u = new Uint8Array(b);
  let s = 0;
  for (let i = 0; i < u.length; i++) s += u[i]!;
  u[0] = 90;
  return s;
}
export function crossing(): void {
  console.log(roundTrip(Uint8Array, mark));
}
export function detach(): void {
  console.log(detached(Uint8Array));
}
