import { execFile } from "node:child_process";
import { copyFile, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, expect, test } from "vitest";
import { createDeterministicArchive, normalizeArchive } from "../scripts/archive.mjs";

const run = promisify(execFile);
const dirs: string[] = [];
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

/** Where a BSD archive's 32-bit symbol table names end (after the last
 * name its entries point at) and where the member ends. */
function symbolTablePadding(bytes: Buffer): { from: number; end: number } | null {
  let offset = 8;
  while (offset < bytes.length) {
    const size = Number(bytes.subarray(offset + 48, offset + 58).toString("ascii").trim());
    const field = bytes.subarray(offset, offset + 16).toString("ascii").trimEnd();
    const long = /^#1\/(\d+)$/.exec(field);
    const nameBytes = long === null ? 0 : Number(long[1]);
    const name = long === null ? field : bytes.subarray(offset + 60, offset + 60 + nameBytes).toString("ascii").replace(/\0+$/, "");
    if (name.startsWith("__.SYMDEF") && !name.startsWith("__.SYMDEF_64")) {
      const start = offset + 60 + nameBytes;
      const entries = bytes.readUInt32LE(start);
      const strings = start + 4 + entries + 4;
      let from = strings;
      for (let entry = start + 4; entry < start + 4 + entries; entry += 8)
        from = Math.max(from, bytes.indexOf(0, strings + bytes.readUInt32LE(entry)) + 1);
      return { from, end: offset + 60 + size };
    }
    offset += 60 + size + (size % 2);
  }
  return null;
}

test.runIf(process.platform === "darwin")(
  "an archive's symbol table padding is zeroed, so the same objects make the same archive",
  async () => {
    const dir = await mkdtemp(join(tmpdir(), "scriptw-archive-"));
    dirs.push(dir);
    // Three-byte names leave the string table padded.
    await writeFile(join(dir, "a.c"), "int ab(void) { return 1; }\n");
    await writeFile(join(dir, "b.c"), "int abc(void) { return 2; }\n");
    for (const name of ["a", "b"])
      await run("clang", ["-c", join(dir, `${name}.c`), "-o", join(dir, `${name}.o`)]);
    const archive = join(dir, "lib.a");
    await createDeterministicArchive("ar", archive, [join(dir, "a.o"), join(dir, "b.o")]);
    const clean = await readFile(archive);
    const padding = symbolTablePadding(clean);
    expect(padding).not.toBeNull();
    expect(padding!.end).toBeGreaterThan(padding!.from);

    // What Apple's ranlib can leave after the last name: whatever was in memory.
    const dirty = Buffer.from(clean);
    dirty.fill(0x25, padding!.from, padding!.end);
    const copy = join(dir, "dirty.a");
    await writeFile(copy, dirty);
    await normalizeArchive(copy);
    expect((await readFile(copy)).equals(clean)).toBe(true);

    // The normalized archive still links: its map names both functions.
    await copyFile(copy, join(dir, "check.a"));
    const { stdout } = await run("nm", [join(dir, "check.a")]);
    expect(stdout).toContain("_ab");
    expect(stdout).toContain("_abc");
  },
);
