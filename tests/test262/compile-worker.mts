// A separate process lets the runner bound compiler hangs and crashes as well
// as program execution. It imports the current compiler source, like Vitest.
import { readFileSync, writeFileSync } from "node:fs";
import { compile } from "../../packages/compiler/src/index.js";

async function main(): Promise<void> {
  const request = JSON.parse(readFileSync(process.argv[2]!, "utf8"));
  // The native-any profile compiles as tests/untyped-js does (a native page program with native any: the host pack in
  // SCRIPTW_HOST_PACK).
  if (request.profile === "native-any") process.env["SCRIPTC_EXPERIMENT_LLVM_NATIVE_ANY"] = "1";
  const result = await compile(request.entry, request.profile === "native-any" ? {
    outDir: request.workDir, outPath: request.binary, outputKind: "exe", backend: "llvm", browser: true, dynModel: "native", nodeHost: true,
    nodeBuiltins: "native", npmStatic: "auto", projectLib: true, experimentalTsNativeAny: true, sanitize: request.sanitize,
  } : {
    outDir: request.workDir,
    outPath: request.binary,
    dynamic: false,
    sanitize: request.sanitize,
    ...(request.backend === "default" ? {} : { backend: request.backend }),
  });
  writeFileSync(request.result, JSON.stringify(result.ok
    ? { ok: true, backend: result.backend }
    : { ok: false, diagnostics: result.diagnostics }));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
