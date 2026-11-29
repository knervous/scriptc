// Generates cell.gen.ts, the record layout of relaxed.ts (the layout library's layoutSource). Run: node tests/wgsl-kernels/gen-cell.mjs
import fs from "node:fs";
import { layout, layoutSource } from "../../packages/intrinsics/layout.ts";

export const CELL = layout("Cell", [
  { name: "temp", type: "f32" }, { name: "tag", type: "u16" }, { name: "heat", type: "f32" }, { name: "flags", type: "u32" },
  { name: "count", type: "i32" }, { name: "mass", type: "f64" },
]);
fs.writeFileSync(new URL("./cell.gen.ts", import.meta.url), layoutSource(CELL));
