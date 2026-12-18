import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { checkPreflight, loadProgram } from "./program-node.js";
import { setWasmGcLane } from "./browser-target.js";
import { pureBundlerAssetSpecifier } from "./npm-static-prune.js";

const fixtureRoot = join(import.meta.dirname, "../../../../tests/fixtures/npm-static");

function moduleOrder(
  entry: string,
  packages: string | string[],
): { files: string[]; diagnostics: string[] } {
  const load = loadProgram(join(fixtureRoot, entry), {
    npmStatic: typeof packages === "string" ? [packages] : packages,
  });
  try {
    const diagnostics = checkPreflight(load);
    return {
      files: load.moduleOrder.map((sf) => sf.fileName),
      diagnostics: diagnostics.map((d) => d.code),
    };
  } finally {
    load.dispose();
  }
}

// The fork's cases. (The merge kept a second copy of upstream's tests here; their copies are in upstream's block below.)
describe("npm static re-export pruning, the fork's cases", () => {
  // A package star re-export (purebarrel's spare module: `export * from "picocolors"`) keeps its SC1014 fence on the
  // WasmGC emitter, which binds only the names an npm import or a named re-export lists; upstream admits it elsewhere
  // (the next block's "a requested namespace retains its module edge").
  test("a requested namespace retains its module edge and, on the WasmGC emitter, its preflight fence", () => {
    setWasmGcLane(true);
    try {
      const { files, diagnostics } = moduleOrder("purebarrel-spare-cli.ts", "purebarrel");
      expect(files.some((file) => file.endsWith("/purebarrel/dist/esm/spare.js"))).toBe(true);
      expect(diagnostics).toContain("SC1014");
    } finally {
      setWasmGcLane(false);
    }
  });

  test("a barrel's forwarding imports prune like re-exports, through a guarded builtin import", () => {
    const { files, diagnostics } = moduleOrder("forwardbarrel-cli.ts", "forwardbarrel");
    expect(diagnostics).toEqual([]);
    for (const kept of ["index.js", "used.js", "local.js"]) expect(files.some((file) => file.endsWith(`/forwardbarrel/${kept}`)), kept).toBe(true);
    for (const dropped of ["spare.js", "other.js"]) expect(files.some((file) => file.endsWith(`/forwardbarrel/${dropped}`)), dropped).toBe(false);
  });

  test("a forwarded import under another local name keeps the module it names when asked", () => {
    const { files, diagnostics } = moduleOrder("forwardbarrel-renamed-cli.ts", "forwardbarrel");
    expect(diagnostics).toEqual([]);
    expect(files.some((file) => file.endsWith("/forwardbarrel/other.js"))).toBe(true);
    expect(files.some((file) => file.endsWith("/forwardbarrel/used.js"))).toBe(false);
  });
});

describe("source package re-export pruning", () => {
  const sourceRoot = join(import.meta.dirname, "../../../../tests/fixtures/source-sideeffects");
  const order = (): string[] => {
    const load = loadProgram(join(sourceRoot, "app/main.ts"), {});
    try {
      expect(checkPreflight(load).map((d) => d.code)).toEqual([]);
      return load.moduleOrder.map((sf) => sf.fileName);
    } finally {
      load.dispose();
    }
  };
  const has = (files: string[], tail: string): boolean => files.some((file) => file.endsWith(tail));

  test("a sideEffects-free source package drops unused named and namespace re-exports with their trees", () => {
    const files = order();
    for (const kept of ["/purelib/src/index.ts", "/purelib/src/used.ts", "/purelib/src/helper.ts"]) expect(has(files, kept), kept).toBe(true);
    for (const dropped of ["/purelib/src/spare.ts", "/purelib/src/deep.ts", "/purelib/src/ns.ts"]) expect(has(files, dropped), dropped).toBe(false);
  });

  test("a nested barrel forwards only the names asked of it", () => {
    const files = order();
    expect(has(files, "/purelib/src/group/index.ts")).toBe(true);
    expect(has(files, "/purelib/src/group/a.ts")).toBe(true);
    expect(has(files, "/purelib/src/group/b.ts")).toBe(false);
  });

  test("a source package without sideEffects metadata keeps every module it re-exports", () => {
    const files = order();
    expect(has(files, "/impurelib/src/kept.ts")).toBe(true);
    expect(has(files, "/impurelib/src/other.ts")).toBe(true);
  });

  test("a kept re-export no importer asks a name of still loads its module and the modules it imports", () => {
    // ring.ts reaches bell.ts, which the package's sideEffects list names, so `export { ring }` is kept though only
    // `tone` is asked for: Node evaluates ring.ts, and with it bell.ts and label.ts.
    const load = loadProgram(
      join(import.meta.dirname, "../../../../tests/wasmgc-browser/fixtures/source-package-kept-reexport.ts"),
      {},
    );
    try {
      expect(checkPreflight(load).map((d) => d.code)).toEqual([]);
      const files = load.moduleOrder.map((sf) => sf.fileName);
      for (const kept of ["/chimes/src/tone.ts", "/chimes/src/ring.ts", "/chimes/src/bell.ts", "/chimes/src/label.ts"])
        expect(has(files, kept), kept).toBe(true);
    } finally {
      load.dispose();
    }
  });
});

describe("source package re-export pruning across a bundler asset import", () => {
  // shadelib's index re-exports shaded.ts, which imports `./shade.wgsl?raw` (no program file) and tint.ts; the app
  // asks only for `used`. (Off the WasmGC emitter preflight refuses the raw import's default binding, SC1012.)
  const order = (wasmGc: boolean): { files: string[]; diagnostics: string[] } => {
    setWasmGcLane(wasmGc);
    const load = loadProgram(join(import.meta.dirname, "../../../../tests/fixtures/source-sideeffects-assets/app/main.ts"), {});
    try {
      const diagnostics = checkPreflight(load).map((d) => d.code);
      return { files: load.moduleOrder.map((sf) => sf.fileName), diagnostics };
    } finally {
      load.dispose();
      setWasmGcLane(false);
    }
  };
  const has = (files: string[], tail: string): boolean => files.some((file) => file.endsWith(tail));

  test("names only relative raw, url, worker and inline imports", () => {
    for (const spec of ["./a.wgsl?raw", "../shaders/b.wgsl?raw", "./w.ts?worker", "./x.wasm?url", "./s.ts?sharedworker", "./c.css?inline"])
      expect(pureBundlerAssetSpecifier(spec), spec).toBe(true);
    for (const spec of ["virtual:thing?raw", "pkg/a.wgsl?raw", "./a.wgsl", "./a.wgsl?raw&x", "./w.ts?worker&inline"])
      expect(pureBundlerAssetSpecifier(spec), spec).toBe(false);
  });

  test("on the WasmGC emitter the import leaves its module pure, so a re-export nobody asks of prunes with its tree", () => {
    const { files, diagnostics } = order(true);
    expect(diagnostics).toEqual([]);
    expect(has(files, "/shadelib/src/used.ts")).toBe(true);
    for (const dropped of ["/shadelib/src/shaded.ts", "/shadelib/src/tint.ts"]) expect(has(files, dropped), dropped).toBe(false);
  });

  test("elsewhere the unresolved edge keeps the re-export, which loads its module and the modules it imports", () => {
    const { files } = order(false);
    for (const kept of ["/shadelib/src/used.ts", "/shadelib/src/shaded.ts", "/shadelib/src/tint.ts"]) expect(has(files, kept), kept).toBe(true);
  });
});

describe("npm static namespace re-export pruning", () => {
  test("the named package's sideEffects declaration skips unused namespace exports through a nested ESM scope", () => {
    const { files, diagnostics } = moduleOrder("purebarrel-cli.ts", "purebarrel");
    expect(diagnostics).toEqual([]);
    expect(files.some((file) => file.endsWith("/purebarrel/dist/esm/feature.js"))).toBe(true);
    expect(files.some((file) => file.endsWith("/purebarrel/dist/esm/spare.js"))).toBe(false);
  });

  test("a requested namespace retains its module edge", () => {
    const { files, diagnostics } = moduleOrder("purebarrel-spare-cli.ts", "purebarrel");
    // The edge is the point: the requested namespace is not pruned. The
    // spare module's `export * from "picocolors"` is a package star
    // re-export, which lowers now, so the old SC1014 fence is gone.
    expect(files.some((file) => file.endsWith("/purebarrel/dist/esm/spare.js"))).toBe(true);
    expect(diagnostics).toEqual([]);
  });

  test("a package without sideEffects metadata retains unused module initialization", () => {
    const { files, diagnostics } = moduleOrder("statefulbarrel-cli.ts", "statefulbarrel");
    expect(diagnostics).toEqual([]);
    expect(files.some((file) => file.endsWith("/statefulbarrel/spare.js"))).toBe(true);
  });

  test("an empty named import still requests module initialization", () => {
    const { files, diagnostics } = moduleOrder("statefulbarrel-empty-cli.ts", "statefulbarrel");
    expect(diagnostics).toEqual([]);
    expect(files.some((file) => file.endsWith("/statefulbarrel/index.js"))).toBe(true);
    expect(files.some((file) => file.endsWith("/statefulbarrel/spare.js"))).toBe(true);
  });

  test("a dependency cycle inherits an impure sibling before pruning a namespace re-export", () => {
    const { files, diagnostics } = moduleOrder("cycle-cli.ts", [
      "cycle-a",
      "cycle-b",
      "cycle-impure",
    ]);
    expect(diagnostics).toEqual([]);
    expect(files.some((file) => file.endsWith("/cycle-b/spare.js"))).toBe(true);
    expect(files.some((file) => file.endsWith("/cycle-impure/index.js"))).toBe(true);
  });
  test("per-file sideEffects patterns retain initialization through imports and cycles", () => {
    const { files, diagnostics } = moduleOrder("selectivebarrel-cli.ts", "selectivebarrel");
    expect(diagnostics).toEqual([]);
    expect(files.some((file) => file.endsWith("/selectivebarrel/spare.js"))).toBe(false);
    for (const name of [
      "feature.js",
      "effects/start.js",
      "bridge.js",
      "loop-a.js",
      "loop-b.js",
      "nested/custom.init.js",
      "braced/a.js",
    ]) {
      expect(
        files.some((file) => file.endsWith(`/selectivebarrel/${name}`)),
        name,
      ).toBe(true);
    }
  });
});
