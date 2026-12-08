/* A fixed-arity function passed where a rest signature is expected (`(event, path) => ...` into a `(event: E, ...args:
 * A[]) => unknown` slot, the shape of an IPC listener registry): the adapter passes the slot's leading parameters as
 * they are and gives each further parameter the rest array's element at its place (undefined when the call has none).
 * The output is Node's for the same program. */
import { execFile } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { compile } from "@scriptc/compiler";

const execFileAsync = promisify(execFile);
const outDir = join(import.meta.dirname, "../../node_modules/.cache/scriptc-tests/rest-slot-adapter");

const PROGRAM = `type Ev = { id: number };
function on(listener: (event: Ev, ...args: (string | number)[]) => unknown): void { console.log("result", listener({ id: 7 }, "path", 3)); }
function onShort(listener: (event: Ev, ...args: (string | number)[]) => unknown): void { console.log("result", listener({ id: 8 })); }
on((event) => { console.log("one", event.id); });
on((event, path: string | number, n: string | number) => { console.log("three", event.id, path, n); return typeof n; });
on((event, path?: string | number) => { console.log("opt", path); });
onShort((event, path?: string | number) => { console.log("short opt", event.id, path); });
`;

test("fixed-arity functions run through a rest-signature slot as Node runs them", async () => {
  mkdirSync(outDir, { recursive: true });
  const file = join(outDir, "main.ts");
  writeFileSync(file, PROGRAM);
  const exe = join(outDir, process.platform === "win32" ? "main.exe" : "main");
  const r = await compile(file, { outPath: exe, outDir, backend: "llvm" });
  expect((r.diagnostics ?? []).map((d) => `${d.code}: ${d.message}`)).toEqual([]);
  expect(r.ok).toBe(true);
  const { stdout } = await execFileAsync(exe);
  expect(stdout).toBe("one 7\nresult undefined\nthree 7 path 3\nresult number\nopt path\nresult undefined\nshort opt 8 undefined\nresult undefined\n");
});
