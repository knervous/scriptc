// scripts/gate-select.mjs: which checks a set of changed files needs.
import assert from "node:assert/strict";
import test from "node:test";
import { selectChecks } from "../../scripts/gate-select.mjs";

const checksOf = (files) => {
  const { checks, rebuild } = selectChecks(files);
  return { gate: checks.gate.length > 0, native: checks["native-suites"].length > 0, rebuild };
};

test("a change only under the C runtime, the native host or the LLVM backend needs the native suites, not the gate", () => {
  assert.deepEqual(checksOf(["packages/runtime/src/scr_map.c"]), { gate: false, native: true, rebuild: ["runtime pack"] });
  assert.deepEqual(checksOf(["native/host/src/window.rs"]), { gate: false, native: true, rebuild: ["native host"] });
  assert.deepEqual(checksOf(["packages/compiler/src/backend/llvm/emitter.ts"]), { gate: false, native: true, rebuild: [] });
  assert.deepEqual(checksOf(["native/llvm-codegen/src/emit.cpp"]), { gate: false, native: true, rebuild: ["LLVM helper"] });
});

test("the front end and the compiler's shared parts need both; the WasmGC backend needs the gate", () => {
  assert.deepEqual(checksOf(["packages/compiler/src/frontend/program.ts"]), { gate: true, native: true, rebuild: [] });
  assert.deepEqual(checksOf(["packages/compiler/src/ir/ir.ts"]), { gate: true, native: true, rebuild: [] });
  assert.deepEqual(checksOf(["packages/compiler/src/backend/wasmgc/emitter.ts"]), { gate: true, native: false, rebuild: [] });
});

test("an unknown path needs everything; text no build reads needs nothing", () => {
  assert.deepEqual(checksOf(["somewhere/new.ts"]), { gate: true, native: true, rebuild: [] });
  assert.deepEqual(checksOf(["npm/wasmgc/CHANGELOG.md", "docs/content/docs/limitations.mdx".replace(".mdx", ".md")]), { gate: false, native: false, rebuild: [] });
  assert.deepEqual(checksOf(["packages/runtime/src/scr_map.c", "packages/compiler/src/backend/wasmgc/host.ts"]), { gate: true, native: true, rebuild: ["runtime pack"] });
});
