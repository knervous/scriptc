/* How a host archive was built, read from the archive itself: the host's build leaves a symbol that names its profile
 * (native/host/crates/scriptc-host-core/src/lib.rs), and an archive's first member is its symbol table (ar's `__.SYMDEF`
 * on macOS, `/` elsewhere and in a Windows .lib), so finding the name there takes a read of that member alone. */
import { closeSync, openSync, readSync } from "node:fs";

/** The symbol table is a few megabytes for the largest host; a member past this is no symbol table. */
const MAX_TABLE = 256 << 20;

/** "small" for the small profile's build (build-electron-host.mjs --small), "release" for any other, null for an archive
 * that names neither (built before the mark, or no archive). */
export function hostArchiveBuild(path: string): "small" | "release" | null {
  let fd: number;
  try { fd = openSync(path, "r"); } catch { return null; }
  try {
    const head = Buffer.alloc(8 + 60);
    if (readSync(fd, head, 0, head.length, 0) !== head.length) return null;
    const magic = head.toString("latin1", 0, 8);
    if (magic !== "!<arch>\n" && magic !== "!<thin>\n") return null;
    const size = Number(head.toString("latin1", 8 + 48, 8 + 58).trim());
    if (!Number.isSafeInteger(size) || size <= 0 || size > MAX_TABLE) return null;
    const table = Buffer.alloc(size);
    if (readSync(fd, table, 0, size, head.length) !== size) return null;
    if (table.includes("scriptc_host_build_small")) return "small";
    if (table.includes("scriptc_host_build_release")) return "release";
    return null;
  } finally {
    closeSync(fd);
  }
}
