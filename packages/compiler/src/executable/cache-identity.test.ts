import { expect, test } from "vitest";
import { executableEnvironmentSwitches, executableLaneIdentity } from "./cache-identity.js";

test("options the key names, or that cannot change the output, leave the identity empty", () => {
  const opts = {
    outPath: "/a/b/app", outDir: "/a/b", outputKind: "exe", emitIr: false, sanitize: undefined, backend: "llvm",
    optimization: "release", npmStatic: "auto", cacheDir: "/c", onDeferred: () => undefined, hostLib: "/h.a",
  };
  expect(executableLaneIdentity(opts, null, {})).toBe("");
  // The CLI's startup route builds the same suffix from no options.
  expect(executableLaneIdentity({}, null, { SCRIPTC_CACHE_DIR: "/c", SCRIPTC_TIMING: "1", SCRIPTC_CODEGEN_JOBS: "4" })).toBe("");
});

test("every other option, the speed posture and the compiler's switches change the identity", () => {
  const base = executableLaneIdentity({ browser: true, define: { a: "1" } }, null, {})!;
  expect(base).toMatch(/^:lane-[0-9a-f]{16}$/);
  // Options outside the old allowlist.
  expect(executableLaneIdentity({ browser: true, define: { a: "1" }, strictFrontend: true }, null, {})).not.toBe(base);
  expect(executableLaneIdentity({ browser: true, define: { a: "1" }, experimentalTsFences: true }, null, {})).not.toBe(base);
  expect(executableLaneIdentity({ optimization: "speed" }, null, {})).not.toBe(executableLaneIdentity({ optimization: "release" }, null, {}));
  // The compiler's environment switches.
  expect(executableLaneIdentity({ browser: true, define: { a: "1" } }, null, { SCRIPTC_ARENAS: "0" })).not.toBe(base);
  expect(executableLaneIdentity({}, null, { SCRIPTW_HOST_PACK: "/p" })).not.toBe("");
  // A source rewrite (migration edits, a partial build's fences).
  expect(executableLaneIdentity({ browser: true, define: { a: "1" } }, "rewrite", {})).not.toBe(base);
  // Object keys in any order are the same option.
  expect(executableLaneIdentity({ define: { b: "2", a: "1" } }, null, {})).toBe(executableLaneIdentity({ define: { a: "1", b: "2" } }, null, {}));
});

test("an option that is not plain data leaves the build uncached", () => {
  expect(executableLaneIdentity({ wasmLink: new Map() }, null, {})).toBeNull();
  expect(executableLaneIdentity({ capabilities: { check: () => true } }, null, {})).toBeNull();
});

test("the switches are the SCRIPTC_ and SCRIPTW_ variables, sorted", () => {
  expect(executableEnvironmentSwitches({ SCRIPTW_B: "2", SCRIPTC_A: "1", PATH: "/bin", SCRIPTC_TIMING: "1" })).toEqual([
    ["SCRIPTC_A", "1"], ["SCRIPTW_B", "2"],
  ]);
});
