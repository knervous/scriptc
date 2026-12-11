// This file is part of this fork of scriptc (Apache-2.0); see MODIFICATIONS.md.
/* The folder project-gen --electron --native compiles an app's executable into (electron-native.ts).
 *
 * The compiler's early executable cache (executable/executable-cache.ts) keys an entry by its output path, among the
 * rest. A fresh temporary folder per build gave every build its own key, so a build of an unchanged app ran the frontend
 * again (about 75 s of a 100 s todometer build) where it could have restored the last build's executable. Each app now
 * builds in a folder of its own that stays the same from build to build: under the temporary directory, named by the
 * app's real path and its executable's name. The folder is emptied when a build starts and removed when it ends, as the
 * temporary one was. A second build of the same app that starts while one runs takes a fresh folder of its own, so the
 * two never write over each other. */
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export interface BuildFolder {
  /** Where the build writes its executable and intermediates. */
  readonly dir: string;
  /** Whether `dir` is the app's own folder (false: a fresh one, because another build held it). */
  readonly stable: boolean;
  /** Removes the folder and gives the app's folder back. */
  release(): void;
}

/** Whether the build that holds `lock` has ended without giving it back. */
function abandoned(lock: string): boolean {
  let pid: number;
  try {
    pid = Number(readFileSync(join(lock, "pid"), "utf8"));
  } catch {
    // A lock whose holder has not written its pid yet is held.
    return false;
  }
  if (!Number.isInteger(pid) || pid <= 0) return true;
  try {
    process.kill(pid, 0);
    return false;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "ESRCH";
  }
}

/** The folder `app` (a real path) compiles the executable `name` into. */
export function claimBuildFolder(app: string, name: string, root: string = tmpdir()): BuildFolder {
  const parent = join(root, "scriptw-electron-native");
  const dir = join(parent, createHash("sha256").update(`${app}\0${name}`).digest("hex").slice(0, 24));
  const lock = `${dir}.lock`;
  mkdirSync(parent, { recursive: true });
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      mkdirSync(lock);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      if (attempt === 0 && abandoned(lock)) {
        rmSync(lock, { recursive: true, force: true });
        continue;
      }
      const fresh = mkdtempSync(join(parent, "build-"));
      return { dir: fresh, stable: false, release: () => rmSync(fresh, { recursive: true, force: true }) };
    }
    writeFileSync(join(lock, "pid"), String(process.pid));
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir);
    return {
      dir,
      stable: true,
      release: () => {
        rmSync(dir, { recursive: true, force: true });
        rmSync(lock, { recursive: true, force: true });
      },
    };
  }
  throw new Error(`could not claim the build folder ${dir}`);
}
