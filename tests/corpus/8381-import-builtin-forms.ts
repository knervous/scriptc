// import() of a Node builtin: a const specifier (hidden from bundlers), destructured and cast, and in the order Node runs it.
import { writeFileSync, rmSync } from "node:fs";
const file = "8381-import-builtin.tmp";
async function read(): Promise<string> {
  const specifier = "node:fs/promises";
  const { readFile, stat: statOf } = await import(/* @vite-ignore */ specifier) as typeof import("node:fs/promises");
  console.log("imported", (await statOf(file)).size);
  return readFile(file, "utf8");
}
writeFileSync(file, "some text");
const text = read();
console.log("sync tail");
console.log(await text);
const { join } = await import("node:path");
console.log(join("a", "..", "b"));
const named = "node:path";
console.log(((await import(named)) as typeof import("node:path")).basename("x/y.txt"));
rmSync(file);
export {};
