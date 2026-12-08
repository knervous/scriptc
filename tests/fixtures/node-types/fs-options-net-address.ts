import { existsSync, statSync } from "node:fs";
import { mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

function entryIs(path: string, kind: "file" | "directory"): boolean {
  const entry = statSync(path, { throwIfNoEntry: false });
  return kind === "file" ? entry?.isFile() === true : entry?.isDirectory() === true;
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    console.log("before listen", server.address() === null);
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(() => (typeof address === "object" && address ? resolve(address.port) : reject(new Error("no free port"))));
    });
  });
}

async function main(): Promise<void> {
  const root = await mkdtemp(join(tmpdir(), "scriptc-typed-fs-options-"));
  try {
    await writeFile(join(root, "bytes"), new Uint8Array([111, 107]));
    const entry = await stat(join(root, "bytes")).catch(() => null);
    console.log("stat", entry?.isFile(), entry?.size, (await stat(join(root, "none")).catch(() => null))?.isFile());
    console.log("probe", entryIs(join(root, "bytes"), "file"), entryIs(root, "directory"), entryIs(join(root, "none"), "file"));
    await rm(join(root, "none"), { force: true });
    const port = await freePort();
    console.log("port", port > 0 && port < 65536);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
  console.log("removed", !existsSync(root));
}
main();
