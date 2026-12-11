// project-gen's record build on a module's own tests: lists of numbers and lists of such lists, at parameters, results
// and locals, with node:test taken from the record build's runner. And an overlay's TypeScript copy of a JavaScript
// module, which a build reads in place of the module.
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, expect, test } from "vitest";
import { compile } from "../index.js";
import { instantiateWasmGc } from "../backend/wasmgc/host.js";
import { withNodeTestRunner } from "./project-gen.js";
import { readOverlay } from "./overlay.js";

const dirs: string[] = [];
afterAll(() => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });
const fresh = (): string => { const d = mkdtempSync(join(tmpdir(), "scriptw-record-lists-")); dirs.push(d); return d; };

const LIB = `export function spread(points, x) {
  let far = 0
  for (const [px, pz] of points) far = Math.max(far, Math.hypot(px - x, pz))
  return far
}
export function finish(values) {
  const scaled = []
  for (const v of values) scaled.push(v * 2)
  const first = values.length ? values[0] : null
  return scaled
}
export function rows() {
  return [[1, 2], 'x']
}
`;
const TESTS = `import test from 'node:test'
import { finish, rows, spread } from './lib.mjs'
test('lists', () => {
  if (spread([[0, 1], [3, 4]], 1) <= 0) throw new Error('spread')
  if (finish([1, 2, 3]).length !== 3 || finish([]).length !== 0) throw new Error('finish')
  if (rows().length !== 2) throw new Error('rows')
})
`;

test("the record build of a test file sees lists of numbers and lists of such lists", async () => {
  const dir = fresh(), out = join(dir, "out");
  writeFileSync(join(dir, "lib.mjs"), LIB);
  writeFileSync(join(dir, "lib.test.mjs"), TESTS);
  mkdirSync(out, { recursive: true });
  const r = await withNodeTestRunner(out, () => compile(join(dir, "lib.test.mjs"), { outputKind: "wasmgc", browser: true, dynModel: "native", conditions: ["wasmgc"],
    experimentalTsNativeAny: true, profileRecord: true, release: false, optimization: "dev", outPath: join(out, "app.wasm"), outDir: join(out, "gen") } as never));
  expect(r.ok).toBe(true);
  const mod = await instantiateWasmGc(new Uint8Array(readFileSync(join(out, "app.wasm"))), { error: () => {} });
  await mod.main();
  await new Promise((ok) => setTimeout(ok, 20));
  const ex = mod.instance.exports as Record<string, (i?: number) => number>;
  const table = JSON.parse(readFileSync(join(out, "app.wasm.profile-sites.json"), "utf8")) as { kinds: string[]; sites: { kind: string; file: string; fn: string; name?: string; param?: string }[] };
  const slots = 1 + table.kinds.length;
  const saw = (kind: string, fn: string, param = ""): string => table.sites.flatMap((s, k) => s.kind === kind && s.file === join(dir, "lib.mjs") && (s.name ?? s.fn) === fn && (s.param ?? "") === param
    ? [table.kinds.filter((_, j) => ex["__prof_get"]!(k * slots + 1 + j) > 0).join(",")] : []).join(" ");
  expect(saw("param", "spread", "points")).toBe("numberLists");
  expect(saw("param", "finish", "values")).toBe("emptyList,numbers");
  expect(saw("return", "finish")).toBe("emptyList,numbers");
  expect(saw("local", "finish", "scaled")).toBe("emptyList");
  expect(saw("local", "finish", "first")).toBe("null,int32");
  expect(saw("return", "rows")).toBe("array");
}, 120_000);

test("an overlay's TypeScript copy of a JavaScript module is read in its place while the module is unchanged", async () => {
  const dir = fresh(), out = join(dir, "gen"), copy = `export function spread(points: number[][], x: number): number {
  let far = 0
  for (const p of points) far = Math.max(far, Math.hypot(p[0]! - x, p[1]!))
  return far
}
`;
  writeFileSync(join(dir, "lib.mjs"), "export function spread(points, x) { return points.length + x }\n");
  writeFileSync(join(dir, "main.ts"), "import { spread } from './lib.mjs'\nconsole.log(spread([[0, 1]], 2))\n");
  mkdirSync(join(out, "src"), { recursive: true });
  writeFileSync(join(out, "src", "lib.mts"), copy);
  const base = createHash("sha256").update(readFileSync(join(dir, "lib.mjs"), "utf8")).digest("hex");
  writeFileSync(join(out, "overlay.json"), JSON.stringify({ schema: "scriptw-overlay/1", root: "..", files: [{ path: "lib.mjs", copy: "src/lib.mts", base, edits: 1, fences: 0, as: "lib.mts" }] }));
  expect([...readOverlay(out)!.virtual.keys()]).toEqual([join(dir, "lib.mts")]);
  const ir = (await compile(join(dir, "main.ts"), { outputKind: "ir", outPath: join(dir, "main.ir"), outDir: dir, profile: out } as never)) as { ok: boolean; overlay?: { used: string[]; stale: string[] } };
  expect(ir.ok).toBe(true);
  expect(ir.overlay).toEqual({ used: [join(dir, "lib.mjs")], stale: [] });
  expect(readFileSync(join(dir, "main.ir"), "utf8")).toContain("hypot");
  writeFileSync(join(dir, "lib.mjs"), "export function spread(points, x) { return points.length * x }\n");
  expect(readOverlay(out)!.virtual.size).toBe(0);
}, 120_000);

test("a hoisted var's undefined before its first store is not one of its values", async () => {
  const dir = fresh(), out = join(dir, "out");
  writeFileSync(join(dir, "lib.mjs"), `function pick(x) {
  var chosen;
  chosen = x.name;
  var later = chosen + "!";
  return later;
}
console.log(pick({ name: "a" }) + pick({ name: "b" }));
`);
  mkdirSync(out, { recursive: true });
  const r = await compile(join(dir, "lib.mjs"), { outputKind: "wasmgc", browser: true, dynModel: "native", conditions: ["wasmgc"],
    experimentalTsNativeAny: true, profileRecord: true, release: false, optimization: "dev", outPath: join(out, "app.wasm"), outDir: join(out, "gen") } as never);
  expect(r.ok).toBe(true);
  const mod = await instantiateWasmGc(new Uint8Array(readFileSync(join(out, "app.wasm"))), { error: () => {} });
  await mod.main();
  const ex = mod.instance.exports as Record<string, (i?: number) => number>;
  const table = JSON.parse(readFileSync(join(out, "app.wasm.profile-sites.json"), "utf8")) as { kinds: string[]; sites: { kind: string; fn: string; name?: string; param?: string }[] };
  const slots = 1 + table.kinds.length;
  const saw = (param: string): string => table.sites.flatMap((s, k) => s.kind === "local" && (s.param ?? "") === param
    ? [table.kinds.filter((_, j) => ex["__prof_get"]!(k * slots + 1 + j) > 0).join(",")] : []).join(" ");
  // Before: "undefined,string", the hoisted binding's initial value counted as a value it holds.
  expect(saw("chosen")).toBe("string");
}, 120_000);
