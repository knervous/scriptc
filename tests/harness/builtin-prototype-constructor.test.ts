// A built-in prototype answers `constructor` only for the constructors the runtime's global table holds
// (scr_dyn_native.c): Symbol's prototype keeps its named refusal (Symbol's constructor is the compiler's own value), where
// asking the table for "Symbol" aborted the program ("invalid global constructor name", SIGABRT; test262
// Symbol/constructor). Map's answers its constructor. Compiled as the untyped-js cases are (native any); the executable
// links the generic host's archive (SCRIPTC_HOST_LIB or SCRIPTW_HOST_PACK), without which the test is skipped.
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { compile } from "@scriptc/compiler";

const flag = "SCRIPTC_EXPERIMENT_LLVM_NATIVE_ANY";
const before = process.env[flag];
beforeAll(() => { process.env[flag] = "1"; });
afterAll(() => { if (before === undefined) delete process.env[flag]; else process.env[flag] = before; });
const host = Boolean(process.env["SCRIPTC_HOST_LIB"] || process.env["SCRIPTW_HOST_PACK"]);

test.skipIf(!host)("a built-in prototype outside the constructor table refuses `constructor` instead of aborting", async () => {
  const dir = mkdtempSync(join(tmpdir(), "builtin-prototype-constructor-"));
  const entry = join(dir, "main.js");
  // (Symbol.prototype read by name is the compiler's own value; a symbol's prototype reached through the value is the
  // runtime's prototype object.)
  writeFileSync(entry, `console.log(Map.prototype.constructor === Map);
try { console.log(Object.getPrototypeOf(Symbol("66")).constructor === Symbol); } catch (e) { console.log("refused", /not supported yet/.test(e.message)); }
`);
  const r = await compile(entry, { outputKind: "exe", backend: "llvm", browser: true, dynModel: "native", nodeHost: true, nodeBuiltins: "native",
    npmStatic: "auto", projectLib: true, experimentalTsNativeAny: true, outDir: dir, outPath: join(dir, "main") });
  if (!r.ok) throw new Error(r.diagnostics.map((d) => `${d.code} ${d.message}`).join("\n"));
  const native = spawnSync(r.binaryPath!, [], { encoding: "utf8", timeout: 60_000, env: { ...process.env, SCRIPTC_HOST_BACKGROUND: "1" } });
  expect({ status: native.status, signal: native.signal, stdout: native.stdout }).toEqual({ status: 0, signal: null, stdout: "true\nrefused true\n" });
}, 600_000);
