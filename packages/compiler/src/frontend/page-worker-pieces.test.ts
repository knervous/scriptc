import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { pageWorkerPieceName, pageWorkerPieces } from "./page-worker-pieces.js";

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
