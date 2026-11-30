// @options: {"experimentalCastWriteThrough": true}
// @native-only: engine dyn has no Object.create over an untyped prototype; the view of a compiled dyn object is native-dyn only
"use strict";
// Keyed reads through a dictionary view of an object untyped code built: own data slots (numbers and strings), an
// accessor, an inherited key, a missing key, and a key deleted and added again.
import { build } from "./dictionary-cast-view-reads-helper.js";
function readNums(src: unknown, keys: string[]): string {
  const d = src as Record<string, number | undefined>;
  return keys.map((k) => `${k}=${d[k]}`).join(" ");
}
function readStrs(src: unknown, keys: string[]): string {
  const d = src as Record<string, string | undefined>;
  return keys.map((k) => `${k}=${d[k] ?? "-"}`).join(" ");
}
const src = build();
console.log(readNums(src, ["a", "b", "computed", "inherited", "missing"]));
console.log(readStrs(src, ["s", "missing"]));
const view = src as Record<string, number>;
view["a"] = 7;
console.log(readNums(src, ["a", "computed"]), view["a"]! + view["b"]!);
delete view["b"];
console.log(readNums(src, ["b"]));
view["b"] = 9;
console.log(readNums(src, ["b"]), Object.keys(view).join(","));
let total = 0;
for (let r = 0; r < 1000; r++) for (const k of ["a", "b"]) total += view[k]!;
console.log("loop", total);
