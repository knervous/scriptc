import { bytesOf, each, fill, pageScenario, pageView as pageViewOf, rangeErrors, sliced, viewMatrix, writeAfterGrowth } from "aliasview";
const text = (b: ArrayBuffer): string => new TextDecoder().decode(b);
export function compiledBuffers(): void {
  const ab = new ArrayBuffer(24);
  console.log("views", fill(ab));
  console.log("bytes", bytesOf(ab));
  console.log("sliced", sliced(ab));
  console.log("text", text(ab.slice(0, 12)));
  console.log("ranges", rangeErrors(ab));
  console.log("growth", each([() => writeAfterGrowth(ab), () => bytesOf(ab).split(",")[23]]));
  console.log("matrix", each([() => viewMatrix((n: number) => new Float32Array(n))]));
}
export function pageBuffers(): void {
  console.log(pageScenario(Uint8Array));
}
/** A page view (made by the page's own constructor in untyped code) and its buffer, for typed code. */
export function pageView(text: string): { view: { join(s: string): string }; buffer: ArrayBuffer } {
  const v = pageViewOf(Uint8Array, text) as { join(s: string): string; buffer: ArrayBuffer };
  return { view: v, buffer: v.buffer };
}
