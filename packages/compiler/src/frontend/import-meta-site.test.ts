import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test } from "vitest";
import { compile } from "../index.js";
import { setBrowserTarget, setLlvmLane, setSourcePathPrefixMap, setSourceTextRoot } from "./browser-target.js";

afterEach(() => {
  setBrowserTarget(false);
  setLlvmLane(false);
  setSourcePathPrefixMap([]);
  setSourceTextRoot(null);
});

// A native page program built the way `project-gen --electron --native` builds an app: its repository mapped to /app and
// named from there in runtime text. A library beside the repository (a source copy the app imports by path) asks for its
// own URL, as a module that starts a worker does: the program names it under /app, as its stack frames name it, and the
// build machine's folder appears nowhere in the program.
test("import.meta.url of a module outside the mapped folders names no build folder", async () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "import-meta-site-")));
  try {
    const app = join(root, "app");
    mkdirSync(app, { recursive: true });
    mkdirSync(join(root, "lib"), { recursive: true });
    writeFileSync(join(app, "package.json"), JSON.stringify({ name: "app", type: "module" }));
    writeFileSync(join(app, "main.ts"), `import { where } from "../lib/where.js";\nconsole.log(import.meta.url, where());\n`);
    writeFileSync(join(root, "lib/where.ts"), `export function where(): string { return import.meta.url; }\n`);
    const output = join(app, "main.ll");
    const result = await compile(join(app, "main.ts"), {
      outDir: app, outPath: output, outputKind: "llvm", optimization: "dev", browser: true, dynModel: "native",
      sourcePathPrefixMap: [[app, "/app"]], sourceTextRoot: app,
    } as never);
    expect(result.ok ? [] : result.diagnostics.map((d) => `${d.code}: ${d.message}`)).toEqual([]);
    // The program's string constants: what the executable carries (the text's comments do not reach it).
    const strings = [...readFileSync(output, "utf8").matchAll(/c"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]!);
    expect(strings.filter((s) => s.includes("file:///app/main.ts"))).not.toEqual([]);
    expect(strings.filter((s) => /file:\/\/\/app\/external-[0-9a-f]{8}\/where\.ts/.test(s))).not.toEqual([]);
    expect(strings.filter((s) => s.includes(root))).toEqual([]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}, 120_000);
