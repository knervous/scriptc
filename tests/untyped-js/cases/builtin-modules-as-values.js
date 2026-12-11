// @ts-nocheck
// A builtin module's namespace used as an untyped value: stored, passed, its members read by a computed key, spread, its
// keys listed, compared with itself; imported as a namespace, as a default, and through createRequire.
import * as path from "node:path";
import os from "node:os";
import * as fs from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const kept = path, again = path;
const viaRequire = require("node:path");
const pick = (m, name) => m[name];
const call = (m, name, ...args) => m[name](...args);
console.log(typeof kept, kept === again, kept === viaRequire, kept.sep, call(kept, "basename", "/a/b.txt"), pick(kept, "extname")("x.tar.gz"));
console.log(Object.keys(path).includes("join"), Object.keys(path).includes("posix"), path.posix === path, typeof pick(path, "nope"));
const copy = { ...path };
console.log(typeof copy.join, copy.join("a", "b"), "dirname" in copy, Object.keys(copy).length === Object.keys(path).length);
const modules = { os, fs };
console.log(typeof modules.os.platform, typeof modules.os.platform(), typeof modules.fs.existsSync, modules.fs.existsSync("/definitely/not/here"));
console.log(["join", "resolve", "normalize"].map((name) => typeof viaRequire[name]).join());
