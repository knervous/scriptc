import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { compile } from "../src/index.js";

// The combined mode (thread instances that run node:worker_threads workers; DESIGN: one native thread model, stage 1):
// a piece of a thread-instanced program is its own program, so its Workers enter the piece's own worker entry,
// `<entry>_worker_entry`, which runs the piece's code (its worker.root() dispatch), the thread's loop and the module's
// releases. The piece's entry records it (scr_worker_piece_enter) before its code runs, and the piece defines neither
// `main` nor the program-wide `sc_worker_entry`, which every piece would otherwise define. An ordinary worker
// executable keeps both.
const source = `
import { Worker, isMainThread, parentPort } from "node:worker_threads";
if (isMainThread) {
  const w = new Worker(new URL(import.meta.url));
  w.on("message", (m: string) => { console.log("piece got", m); void w.terminate(); });
} else {
  parentPort!.postMessage("from the worker");
}
`;

test("a piece that runs workers has its own worker entry, and no program-wide one", async () => {
  const dir = await mkdtemp(join(tmpdir(), "scriptc-piece-workers-"));
  try {
    const entry = join(dir, "piece.ts");
    await writeFile(entry, source);
    const piece = join(dir, "piece.ll");
    const r = await compile(entry, {
      outDir: dir, outPath: piece, outputKind: "llvm",
      nativeEntry: { symbol: "piece_a_main", runsLoop: false }, threadInstances: true,
    });
    expect(r.ok, JSON.stringify(r.diagnostics)).toBe(true);
    const ll = await readFile(piece, "utf8");
    const entryBody = /^define i32 @piece_a_main\(i32 %argc, ptr %argv\)[^\n]*\{\n([\s\S]*?)^\}/m.exec(ll)![1]!;
    expect(entryBody).toContain("call void @scr_worker_piece_enter(ptr @piece_a_main_worker_entry)");
    const workerBody = /^define internal i32 @piece_a_main_worker_entry\(i32 %root\)[^\n]*\{\n([\s\S]*?)^\}/m.exec(ll)![1]!;
    expect(workerBody).toContain("call i32 @piece_a_main(i32 %argc, ptr %argv)");
    expect(workerBody).toContain("call i32 @scr_thread_run_loop()");
    expect(ll).not.toMatch(/^define [^\n]*@(main|sc_worker_entry|sc_context_entry)\(/m);

    const plain = join(dir, "plain.ll");
    const p = await compile(entry, { outDir: dir, outPath: plain, outputKind: "llvm" });
    expect(p.ok, JSON.stringify(p.diagnostics)).toBe(true);
    const pll = await readFile(plain, "utf8");
    expect(pll).toMatch(/^define i32 @sc_worker_entry\(i32 %root\)/m);
    expect(pll).toMatch(/^define i32 @main\(/m);
    expect(pll).not.toContain("scr_worker_piece_enter");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
