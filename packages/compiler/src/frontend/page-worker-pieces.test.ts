import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { pageWorkerIsModule, pageWorkerPieceName, pageWorkerPieces } from "./page-worker-pieces.js";

function program(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), "page-workers-"));
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(join(dir, name, ".."), { recursive: true });
    writeFileSync(join(dir, name), text);
  }
  return dir;
}

test("piece names follow the host's: worker_<file stem>, every other character _", () => {
  expect(pageWorkerPieceName("/a/square-worker.ts")).toBe("worker_square_worker");
  expect(pageWorkerPieceName("/a/counter.worker.ts")).toBe("worker_counter_worker");
  expect(pageWorkerPieceName("/a/b.mjs")).toBe("worker_b");
});

test("both page spellings are found across the relative module graph, in first-seen order", () => {
  const dir = program({
    "main.ts": `import { start } from "./lib/start.ts";\nimport Counter from "./counter.worker.ts?worker";\nnew Counter(); start();\n`,
    "lib/start.ts": `export function start() { return new Worker(new URL("../square.ts", import.meta.url), { type: "module" }); }\n`,
    "counter.worker.ts": `self.onmessage = () => {};\n`,
    "square.ts": `self.onmessage = () => {};\n`,
  });
  const pieces = pageWorkerPieces(join(dir, "main.ts"));
  expect(pieces.map((p) => [p.name, p.entry, p.source])).toEqual([
    ["worker_counter_worker", "worker_counter_worker_main", join(dir, "counter.worker.ts")],
    ["worker_square", "worker_square_main", join(dir, "square.ts")],
  ]);
});

test("each piece says where the program asks for it, counting the lines of comments", () => {
  const dir = program({
    "main.ts": `/* two\n   lines */\n// one\nimport "./start.ts";\n`,
    "start.ts": `\n/**\n * The worker.\n */\nexport const worker = new Worker(new URL("./w.ts", import.meta.url));\n`,
    "w.ts": "",
  });
  expect(pageWorkerPieces(join(dir, "main.ts")).map((p) => p.asked)).toEqual([{ file: join(dir, "start.ts"), line: 5 }]);
});

test("a program without page workers, and one on node:worker_threads, has no pieces", () => {
  const plain = program({ "main.ts": `// new Worker(new URL("./w.ts", import.meta.url))\nconsole.log(1);\n`, "w.ts": "" });
  expect(pageWorkerPieces(join(plain, "main.ts"))).toEqual([]);
  const node = program({
    "main.ts": `import { Worker } from "node:worker_threads";\nnew Worker(new URL("./w.ts", import.meta.url));\n`,
    "w.ts": "",
  });
  expect(pageWorkerPieces(join(node, "main.ts"))).toEqual([]);
});

test("two worker modules with one file stem are refused: the host finds a worker by its file name", () => {
  const dir = program({
    "main.ts": `new Worker(new URL("./a/w.ts", import.meta.url));\nnew Worker(new URL("./b/w.ts", import.meta.url));\n`,
    "a/w.ts": "",
    "b/w.ts": "",
  });
  expect(() => pageWorkerPieces(join(dir, "main.ts"))).toThrow(/same file name/);
});

test("modules imported through the tsconfig's paths map are scanned, and packages are not", () => {
  const dir = program({
    "tsconfig.json": `{ "extends": "./base.json" }\n`,
    "base.json": `{\n  // the map lives in the config the project extends\n  "compilerOptions": { "baseUrl": "src", "paths": { "@app/*": ["*"], "@app/exact": ["lib/exact.ts"] } }\n}\n`,
    "src/main.ts": `import { store } from "@app/lib/store";\nimport "@app/exact";\nimport "pkg";\nstore();\n`,
    "src/lib/store.ts": `export function store() { return new Worker(new URL("./store.worker.ts", import.meta.url), { type: "module" }); }\n`,
    "src/lib/store.worker.ts": `self.onmessage = () => {};\n`,
    "src/lib/exact.ts": `import Exact from "@app/lib/exact.worker.ts?worker";\nnew Exact();\n`,
    "src/lib/exact.worker.ts": ``,
    "node_modules/pkg/index.ts": `new Worker(new URL("./pkg.worker.ts", import.meta.url));\n`,
    "node_modules/pkg/package.json": `{ "name": "pkg", "main": "index.ts" }\n`,
  });
  expect(pageWorkerPieces(join(dir, "src/main.ts")).map((p) => p.name)).toEqual(["worker_store_worker", "worker_exact_worker"]);
});

test("a worker's URL needs no ./ to name the file beside its module", () => {
  const dir = program({ "main.ts": `new Worker(new URL("w.js", import.meta.url));\nnew Worker(new URL("https://x.example/w.js", import.meta.url));\n`, "w.js": "" });
  expect(pageWorkerPieces(join(dir, "main.ts")).map((p) => p.source)).toEqual([join(dir, "w.js")]);
});

test("a worker is an ES module by an import or export statement or import.meta; a classic script is not", () => {
  const dir = program({
    "imports.js": `import { a } from "./a.js";\nself.onmessage = () => a;\n`,
    "bare.js": `import "./setup.js";\n`,
    "exports.ts": `export {};\nself.onmessage = () => {};\n`,
    "meta.js": `const here = import.meta.url;\n`,
    "classic.js": `importScripts("a.js");\nlet seen = 0;\nself.onmessage = () => seen++;\n`,
    "dynamic.js": `self.onmessage = async () => (await import("./a.js")).a;\n`,
    "commented.js": `// import { a } from "./a.js";\n/* export const b = 1; */\nself.onmessage = () => {};\n`,
  });
  const modules = ["imports.js", "bare.js", "exports.ts", "meta.js", "classic.js", "dynamic.js", "commented.js"].filter((f) => pageWorkerIsModule(join(dir, f)));
  expect(modules).toEqual(["imports.js", "bare.js", "exports.ts", "meta.js"]);
  expect(pageWorkerIsModule(join(dir, "missing.js"))).toBe(false);
});
