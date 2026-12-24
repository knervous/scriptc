// `import ... from "scriptw"`: the compiler (Node only). The loader is `scriptw/host`, which also runs in a page.
export { compile, formatDiagnostic, migrate, proveSplit } from "./compile.mjs";
export { missingWasmFeatures, unsupportedRuntimeMessage, wasmFallbacks } from "./runtime-check.mjs";
