// @dynamic
// util.promisify(execFile) under the dynamic model: the const binding is
// still a compile-time projection (no runtime function value), at file
// scope and inside a function, so its calls run the file and settle with
// { stdout, stderr } as Node's promisified execFile does.
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);

async function inner(): Promise<string> {
  const local = promisify(execFile);
  const { stdout } = await local("printf", ["%s-%s", "a", "b"]);
  return stdout;
}

async function main(): Promise<void> {
  const { stdout, stderr } = await run("printf", ["hi"]);
  console.log("file scope:", stdout, "stderr empty:", stderr === "");
  console.log("function scope:", await inner());
  try {
    await run("/bin/sh", ["-c", "echo oops >&2; exit 3"]);
  } catch (e) {
    console.log("rejected:", (e as Error).message);
  }
}

main();
