// @native-only: an ArrayBuffer as a value (engine dyn has no page form for compiled storage)
// @options: {"npmStatic": ["aliasview"]}
// @known-defect(native, native-any): typed code's view of a page ArrayBuffer is a view of the copy made when the buffer entered compiled code: its write never reaches the page's buffer
// @known-defect-expect: stdout: sum 394 97,98,99,100
// A page ArrayBuffer (with the page's own view over it, made in untyped package code, as getMappedRange() hands a
// buffer out) handed to typed code: a typed array over it, read and written there, and the page's view read
// afterwards.
import { pageView } from "./typed-array-alias-view-lib/entry.ts";
function sumAndMark(b: ArrayBuffer): number {
  const u = new Uint8Array(b);
  let s = 0;
  for (let i = 0; i < u.length; i++) s += u[i]!;
  u[0] = 90;
  return s;
}
const page = pageView("abcd");
try {
  console.log("sum", sumAndMark(page.buffer), page.view.join(","));
} catch (e) {
  console.log((e as Error).name, (e as Error).message);
}
