import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
const home = process.cwd();
const gone = fs.mkdtempSync(path.join(os.tmpdir(), "cwd-"));
process.chdir(gone);
fs.rmdirSync(gone);
const show = (name: string, run: () => string): void => {
  try {
    const text = run();
    console.log(name, text === "" ? "empty" : "text");
  } catch (error) {
    const e = error as NodeJS.ErrnoException;
    console.log(name, e.name, e.message, e.code);
  }
};
show("cwd", () => process.cwd());
show("resolve", () => path.resolve("a"));
show("relative", () => path.relative("a", "b"));
show("absolute", () => path.resolve("/a"));
process.chdir(home);
console.log(process.cwd() === home);
