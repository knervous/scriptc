import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";

const exec = promisify(execFile);

// The combined mode's arena window (scr_alloc_threads.test.c): its thread limit, the arenas host threads park as they
// exit, and the region's per-thread chunks, under UBSan and ThreadSanitizer. Linux and macOS (fork, barriers).
test.skipIf(process.platform !== "linux").each([["-fsanitize=undefined"], ["-fsanitize=thread"]])(
  "the arena window's thread limit holds in the combined mode (%s)",
  async (sanitize) => {
    const scratch = await mkdtemp(join(tmpdir(), "scriptc-alloc-threads-"));
    try {
      const binary = join(scratch, "alloc-threads");
      await exec("clang", [
        "-std=c11",
        "-O1",
        "-Wall",
        "-Wextra",
        "-Wno-missing-field-initializers",
        "-D_GNU_SOURCE",
        sanitize,
        "-DSCR_WORKERS",
        "-DSCR_THREAD_INSTANCES",
        "-DSCR_WORKER_INSTANCES",
        "-pthread",
        join(import.meta.dirname, "scr_alloc_threads.test.c"),
        join(import.meta.dirname, "scr_alloc.c"),
        "-o",
        binary,
      ]);
      const result = await exec(binary, [], {
        env: { ...process.env, TSAN_OPTIONS: "halt_on_error=1", UBSAN_OPTIONS: "halt_on_error=1" },
        timeout: 120_000,
      });
      expect(result.stdout).toBe("arena window thread limit holds\n");
      expect(result.stderr).toBe("");
    } finally {
      await rm(scratch, { recursive: true, force: true });
    }
  },
);
