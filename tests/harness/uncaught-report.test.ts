// The uncaught report of a thrown value that is no Error (runtime scr_exception.c, scr_json.c scr_dyn_uncaught_text):
// Node prints util.inspect(value) after its source excerpt, and scriptc, after its documented "Uncaught " prefix, prints
// the same text: `Test262Error { message: 'x' }` for an object a constructor function made (test262's harness throws
// one for each failed assertion), nested objects and arrays five levels deep and inspect's line breaking, as Node's report shows them.
// Before, every such value printed as "[object]". (A thrown function is a typed closure, not a checked-dynamic value, and
// still prints so.) Each program also runs under Node, whose report must hold the same
// text. Compiled as the untyped-js cases are (native any). The executable links the generic host's archive:
// SCRIPTC_HOST_LIB or a host pack (SCRIPTW_HOST_PACK); without one, the test is skipped.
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

const ctor = `function Test262Error(message) { this.message = message || ""; }
Test262Error.prototype.toString = function () { return "Test262Error: " + this.message; };
`;
const cases: [string, string, string][] = [
  ["constructor", `${ctor}throw new Test262Error("x");`, "Test262Error { message: 'x' }"],
  ["long", `${ctor}throw new Test262Error("Expected SameValue(«undefined», «function») to be true, in the descriptor check");`,
    "Test262Error {\n  message: 'Expected SameValue(«undefined», «function») to be true, in the descriptor check'\n}"],
  ["nested", `throw { a: 1, b: "two", c: { d: [1, 2] }, "e-f": null, g: undefined };`,
    "{ a: 1, b: 'two', c: { d: [ 1, 2 ] }, 'e-f': null, g: undefined }"],
  ["array", `throw [1, "a", [true, -0]];`, "[ 1, 'a', [ true, -0 ] ]"],
  // Node's report shows five levels, and an object on one line only when the last object inside it is fewer than three
  // levels deeper.
  ["deep", `throw { x: 1, a: { b: { c: { d: { e: { f: { g: 1 } } } } } } };`,
    "{\n  x: 1,\n  a: {\n    b: {\n      c: { d: { e: { f: [Object] } } }\n    }\n  }\n}"],
  ["null prototype", `const o = Object.create(null); o.k = 1; throw o;`, "[Object: null prototype] { k: 1 }"],
  // A throw after the program wrote output: the native page's host reports it (its task's exception, taken through
  // scr_host_take_exception), with the same text.
  ["host-reported", `${ctor}console.log("start"); throw new Test262Error("y");`, "Test262Error { message: 'y' }"],
];

for (const [name, source, shown] of cases) {
  test.skipIf(!host)(`a thrown ${name} value is reported as util.inspect prints it`, async () => {
    const dir = mkdtempSync(join(tmpdir(), "uncaught-report-"));
    const entry = join(dir, "main.js");
    writeFileSync(entry, `const n = Math.random() > 2 ? 1 : 0;\nif (n === 0) { ${source} }\n`);
    const r = await compile(entry, { outputKind: "exe", backend: "llvm", browser: true, dynModel: "native", nodeHost: true, nodeBuiltins: "native",
      npmStatic: "auto", projectLib: true, experimentalTsNativeAny: true, outDir: dir, outPath: join(dir, "main") });
    if (!r.ok) throw new Error(r.diagnostics.map((d) => `${d.code} ${d.message}`).join("\n"));
    const native = spawnSync(r.binaryPath!, [], { encoding: "utf8", timeout: 60_000, env: { ...process.env, SCRIPTC_HOST_BACKGROUND: "1" } });
    // (A native page goes on after a task's exception, as a browser does, so only the program's own top level exits.)
    if (name !== "host-reported") expect(native.status).not.toBe(0);
    expect(native.stderr.replace(/ \(in a task\)\n?$/, "\n").trimEnd()).toBe(`Uncaught ${shown}`);
    // Node's report holds the same text after its source excerpt.
    const node = spawnSync(process.execPath, [entry], { encoding: "utf8", timeout: 60_000 });
    expect(node.stderr).toContain(`\n${shown}\n`);
  }, 600_000);
}
