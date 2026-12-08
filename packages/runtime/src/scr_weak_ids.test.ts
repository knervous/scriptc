import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";

const exec = promisify(execFile);

/* The unit links alone: the test supplies what it calls. */
test.skipIf(process.platform === "win32")("weak id tables match a model (address)", async () => {
  const dir = await mkdtemp(join(tmpdir(), "scriptc-weak-ids-"));
  try {
    const bin = join(dir, "weak-ids");
    await exec("clang", [
      "-std=c11", "-O1", "-g", "-DSCR_WORKERS", "-fsanitize=address,undefined",
      ...(process.platform === "linux" ? ["-D_GNU_SOURCE"] : []),
      join(import.meta.dirname, "scr_weak_ids.test.c"), join(import.meta.dirname, "scr_weak_ids.c"),
      "-o", bin, ...(process.platform === "linux" ? ["-lm"] : []),
    ]);
    const result = await exec(bin, [], { timeout: 60000, env: { ...process.env, UBSAN_OPTIONS: "halt_on_error=1" } });
    expect(result.stdout).toBe("weak id tables match the model\n");
    expect(result.stderr).toBe("");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
