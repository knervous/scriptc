// fs and fs/promises forms a desktop app's file service reaches:
// fs.promises.rm with { recursive, force } (and retries), fs.promises.mkdtemp,
// fs.promises.writeFile of bytes, statSync/lstatSync with throwIfNoEntry
// (Stats | undefined), and Stats/Dirent methods behind optional chains.
import { existsSync, lstatSync, mkdirSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

function entryIs(path: string, kind: "file" | "directory"): boolean {
  const entry = statSync(path, { throwIfNoEntry: false });
  return kind === "file" ? entry?.isFile() === true : entry?.isDirectory() === true;
}

async function sizeOf(path: string): Promise<number | null> {
  const entry = await stat(path).catch(() => null);
  if (!entry?.isFile()) return null;
  return entry.size;
}

async function main(): Promise<void> {
  const dir = await mkdtemp(join(tmpdir(), "scr-fsopts-"));
  console.log("mkdtemp:", dir.startsWith(join(tmpdir(), "scr-fsopts-")), dir.length > join(tmpdir(), "scr-fsopts-").length);
  mkdirSync(join(dir, "sub"));
  await writeFile(join(dir, "bytes.bin"), new Uint8Array([104, 105, 10]));
  console.log("bytes:", JSON.stringify(await readFile(join(dir, "bytes.bin"), "utf8")));
  writeFileSync(join(dir, "sub", "inner.txt"), "inner");

  console.log("entryIs:", entryIs(join(dir, "bytes.bin"), "file"), entryIs(join(dir, "sub"), "directory"),
    entryIs(join(dir, "sub"), "file"), entryIs(join(dir, "missing"), "file"));
  const missing = statSync(join(dir, "missing"), { throwIfNoEntry: false });
  console.log("missing:", missing === undefined, missing?.isFile());
  const present = statSync(join(dir, "bytes.bin"), { throwIfNoEntry: true });
  console.log("present:", present.isFile(), present.size);
  const flag = process.argv.length < 0;
  console.log("runtime flag:", statSync(join(dir, "missing"), { throwIfNoEntry: flag }) === undefined);
  try {
    statSync(join(dir, "missing"), { throwIfNoEntry: true });
  } catch (e) {
    console.log("throws:", (e as NodeJS.ErrnoException).code);
  }
  symlinkSync(join(dir, "bytes.bin"), join(dir, "link"));
  const link = lstatSync(join(dir, "link"), { throwIfNoEntry: false });
  console.log("lstat:", link?.isSymbolicLink(), link?.isFile(), lstatSync(join(dir, "nolink"), { throwIfNoEntry: false }) === undefined);

  console.log("sizeOf:", await sizeOf(join(dir, "bytes.bin")), await sizeOf(join(dir, "sub")), await sizeOf(join(dir, "missing")));
  const rows = await readdir(dir, { withFileTypes: true });
  const first = rows.find((r) => r.name === "sub");
  console.log("dirent:", first?.isDirectory(), rows.find((r) => r.name === "none")?.isFile());

  await rm(join(dir, "missing"), { force: true });
  try {
    await rm(join(dir, "missing"));
  } catch (e) {
    console.log("rm rejects:", (e as NodeJS.ErrnoException).code);
  }
  try {
    await rm(join(dir, "sub"), { force: true });
  } catch (e) {
    console.log("rm dir rejects:", (e as NodeJS.ErrnoException).code);
  }
  await rm(join(dir, "sub"), { recursive: true, force: true, maxRetries: 2, retryDelay: 10 });
  console.log("sub gone:", !existsSync(join(dir, "sub")));
  await rm(dir, { recursive: true, force: true });
  console.log("dir gone:", !existsSync(dir));
}

main();
