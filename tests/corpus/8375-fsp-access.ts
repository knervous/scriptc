// fs/promises access(path, mode?): resolves for a path that exists (and is
// executable, with X_OK), rejects with ENOENT for one that does not, and the
// two-callback then() turns that into a boolean, as a probe for a tool on PATH.
import { chmodSync, constants, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { access } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch (e) {
    console.log("rejected:", (e as NodeJS.ErrnoException).code);
    return false;
  }
}

async function main(): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), "scr-fsp-access-"));
  const tool = join(dir, "tool");
  const data = join(dir, "data.txt");
  writeFileSync(tool, "#!/bin/sh\n");
  writeFileSync(data, "data");
  chmodSync(tool, 0o755);
  chmodSync(data, 0o644);
  console.log("exists:", await exists(data), await exists(join(dir, "missing")));
  for (const candidate of [join(dir, "missing"), data, tool]) {
    const runnable = await access(candidate, constants.X_OK).then(() => true, () => false);
    console.log("runnable:", candidate.slice(dir.length + 1), runnable);
  }
  await access(dir, constants.R_OK | constants.W_OK);
  console.log("dir readable and writable");
  rmSync(dir, { recursive: true, force: true });
}

main();
