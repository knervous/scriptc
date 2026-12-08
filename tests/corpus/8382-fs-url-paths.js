// A file URL as an fs path: sync and promise forms, and the second path of a copy.
import { copyFileSync, existsSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { readFile, stat, unlink, writeFile } from "node:fs/promises";
const here = new URL("file://" + process.cwd() + "/");
const at = (name) => new URL(name, here);
writeFileSync(at("8382 a.tmp"), "some text");
console.log(existsSync(at("8382 a.tmp")), existsSync(at("8382-none.tmp")), statSync(at("8382 a.tmp")).size);
console.log(readFileSync(at("8382 a.tmp"), "utf8"), readFileSync(at("8382 a.tmp")).length);
copyFileSync(at("8382 a.tmp"), at("8382-b.tmp"));
const bytes = await readFile(at("8382-b.tmp"));
console.log(await readFile(at("8382-b.tmp"), "utf8"), String(bytes), (await stat(at("8382-b.tmp"))).size);
await writeFile(at("8382-b.tmp"), "more");
console.log(readFileSync("8382-b.tmp", "utf8"));
await unlink(at("8382-b.tmp"));
rmSync(at("8382 a.tmp"));
console.log(existsSync("8382 a.tmp"), existsSync("8382-b.tmp"));
