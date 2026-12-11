// Module workers of a native page program (packages/compiler/src/index.ts buildWorkerPieces) compile as one program
// only when they repeat enough of their own code across their module graphs (PAGE_WORKERS_TOGETHER_MIN_SHARE, 20%):
// one program builds the shared modules once, but for workers that share little it saves little and takes more time
// and memory to build. Below the cutoff each compiles alone, and the build's notes give the measured share.
// pageWorkersTogether forces one way or the other. Which pieces were built shows in the build's worker-pieces folder:
// page-workers.o for one program, worker_<stem>.o for each worker alone. The page refuses (SC1042), so the build stops
// before the link (no host archive needed).
import { existsSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { compile } from "@scriptc/compiler";

const page = 'new Worker(new URL("./a.worker.ts", import.meta.url), { type: "module" });\nnew Worker(new URL("./b.worker.ts", import.meta.url), { type: "module" });\nconst off = false;\nconsole.log(off && "x");\n';

/** Builds the program in `dir` into a fresh folder: what refused it, its notes, and the worker objects it built. */
async function build(dir: string, name: string, pageWorkersTogether?: boolean) {
  const outDir = join(dir, name);
  mkdirSync(outDir);
  const r = await compile(join(dir, "main.ts"), {
    outDir, outPath: join(outDir, "main"), outputKind: "exe", backend: "llvm", browser: true, conditions: ["wasmgc"], optimization: "dev",
    ...(pageWorkersTogether === undefined ? {} : { pageWorkersTogether }),
  });
  const pieces = join(outDir, ".scriptc-worker-pieces");
  return {
    refused: (r.ok ? [] : r.diagnostics).map((d) => `${d.code} ${(d.loc?.file ?? "").slice(dir.length + 1)}`),
    notes: r.notes ?? [],
    objects: existsSync(pieces) ? readdirSync(pieces).filter((f) => f.endsWith(".o")).sort() : [],
  };
}

/** A module of `n` small functions named after `tag`. */
const functions = (tag: string, n: number): string =>
  Array.from({ length: n }, (_, i) => `export function ${tag}${i}(x: number): number { return x * ${i + 2} + ${i}; }\n`).join("");

test("module workers that share most of their code compile as one program, unless the build says otherwise", async () => {
  const dir = mkdtempSync(join(tmpdir(), "page-workers-together-"));
  // Both workers import the same module, much larger than their own: 48.9% of their code repeats.
  writeFileSync(join(dir, "shared.ts"), functions("shared", 40));
  writeFileSync(join(dir, "a.worker.ts"), 'import { shared0 } from "./shared";\nconsole.log(shared0(1));\n');
  writeFileSync(join(dir, "b.worker.ts"), 'import { shared1 } from "./shared";\nconsole.log(shared1(2));\n');
  writeFileSync(join(dir, "main.ts"), page);
  expect(await build(dir, "default")).toEqual({ refused: ["SC1042 main.ts"], notes: [], objects: ["page-workers.o"] });
  // Asked for one piece each, the build makes them without a note.
  expect(await build(dir, "apart", false)).toEqual({ refused: ["SC1042 main.ts"], notes: [], objects: ["worker_a_worker.o", "worker_b_worker.o"] });
}, 600_000);

test("module workers that share almost nothing compile one piece each, and the build says so with the share", async () => {
  const dir = mkdtempSync(join(tmpdir(), "page-workers-apart-"));
  // Each worker has code of its own and shares one small module: 0.9% of their code repeats.
  writeFileSync(join(dir, "unit.ts"), "export const unit = 1;\n");
  writeFileSync(join(dir, "a.worker.ts"), `import { unit } from "./unit";\n${functions("a", 20)}console.log(a0(unit));\n`);
  writeFileSync(join(dir, "b.worker.ts"), `import { unit } from "./unit";\n${functions("b", 20)}console.log(b0(unit));\n`);
  writeFileSync(join(dir, "main.ts"), page);
  const apart = await build(dir, "default");
  expect({ ...apart, notes: [] }).toEqual({ refused: ["SC1042 main.ts"], notes: [], objects: ["worker_a_worker.o", "worker_b_worker.o"] });
  expect(apart.notes).toEqual([expect.stringMatching(/^the module workers a\.worker\.ts, b\.worker\.ts share \d+\.\d% of their code \(cutoff 20%\): one piece each \(pageWorkersTogether: true compiles them as one program\)$/)]);
  const share = Number(/share (\d+\.\d)%/.exec(apart.notes[0]!)![1]);
  expect(share).toBeGreaterThan(0);
  expect(share).toBeLessThan(5);
  // Asked for one program, the build makes it without a note.
  expect(await build(dir, "together", true)).toEqual({ refused: ["SC1042 main.ts"], notes: [], objects: ["page-workers.o"] });
}, 600_000);
