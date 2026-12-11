import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { hostArchiveBuild } from "./host-archive.js";

/** An archive whose first member (the symbol table, as ranlib writes it) holds `symbols`. */
function archive(dir: string, name: string, symbols: string): string {
  const header = (member: string, size: number): string => member.padEnd(16) + "0".padEnd(12) + "0".padEnd(6) + "0".padEnd(6) + "644".padEnd(8) + String(size).padEnd(10) + "`\n";
  const table = `\0\0\0\0${symbols}\0`;
  const path = join(dir, name);
  writeFileSync(path, "!<arch>\n" + header("__.SYMDEF SORTED", table.length) + table + header("a.o/", 2) + "\0\0", "latin1");
  return path;
}

describe("hostArchiveBuild", () => {
  it("reads the build's symbol from the archive's symbol table", () => {
    const dir = mkdtempSync(join(tmpdir(), "host-archive-"));
    try {
      expect(hostArchiveBuild(archive(dir, "small.a", "_scr_host_ops\0_scriptc_host_build_small"))).toBe("small");
      expect(hostArchiveBuild(archive(dir, "release.a", "_scriptc_host_build_release\0_scr_host_ops"))).toBe("release");
      expect(hostArchiveBuild(archive(dir, "old.a", "_scr_host_ops"))).toBeNull();
      writeFileSync(join(dir, "text.a"), "not an archive");
      expect(hostArchiveBuild(join(dir, "text.a"))).toBeNull();
      expect(hostArchiveBuild(join(dir, "missing.a"))).toBeNull();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
