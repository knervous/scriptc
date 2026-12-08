import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test } from "vitest";
import { driverFindsLld, foldingLinkerArgs, inputsWithoutLld, lldLinkerArgs, resolvedLldFile } from "./lld.js";

const directories: string[] = [];
afterEach(() => {
  for (const path of directories.splice(0)) rmSync(path, { recursive: true, force: true });
});

function tool(path: string): string {
  writeFileSync(path, "#!/bin/sh\n");
  chmodSync(path, 0o755);
  return path;
}

function fixture() {
  const root = mkdtempSync(join(tmpdir(), "scriptc-lld-"));
  directories.push(root);
  const llvm = join(root, "llvm", "bin");
  const usr = join(root, "usr", "bin");
  const other = join(root, "other");
  for (const directory of [llvm, usr, other]) mkdirSync(directory, { recursive: true });
  return { root, llvm, usr, other };
}

test.skipIf(process.platform === "win32")(
  "a driver finds ld.lld beside itself, beside its real executable, or on PATH",
  () => {
    const f = fixture();
    const clang = tool(join(f.llvm, "clang"));
    // Without ld.lld anywhere.
    expect(driverFindsLld(clang, { PATH: f.other })).toBe(false);
    expect(resolvedLldFile(clang, { PATH: f.other })).toBeNull();
    // Beside the driver.
    tool(join(f.llvm, "ld.lld"));
    expect(driverFindsLld(clang, { PATH: f.other })).toBe(true);
    expect(resolvedLldFile(clang, { PATH: f.other })).toBe(join(f.llvm, "ld.lld"));
    // A PATH entry that links to the driver: clang looks beside its real executable.
    symlinkSync(clang, join(f.usr, "clang"));
    expect(driverFindsLld("clang", { PATH: f.usr })).toBe(true);
    // A driver elsewhere finds ld.lld on PATH, and not otherwise.
    const gcc = tool(join(f.other, "gcc"));
    expect(driverFindsLld(gcc, { PATH: f.other })).toBe(false);
    expect(driverFindsLld(gcc, { PATH: [f.other, f.llvm].join(":") })).toBe(true);
    expect(driverFindsLld("missing-driver", { PATH: f.llvm })).toBe(false);
  },
);

test.skipIf(process.platform === "win32")(
  "Linux links with the default driver use lld when the driver finds it",
  () => {
    const f = fixture();
    const clang = tool(join(f.llvm, "clang"));
    tool(join(f.llvm, "ld.lld"));
    const env = { PATH: f.other };
    expect(lldLinkerArgs("linux", clang, env)).toEqual(["-fuse-ld=lld"]);
    expect(lldLinkerArgs("darwin", clang, env)).toEqual([]);
    expect(lldLinkerArgs("windows", clang, env)).toEqual([]);
    expect(lldLinkerArgs("linux", clang, { ...env, SCRIPTC_LINKER: clang })).toEqual([]);
  },
);

test("glibc links without lld leave out the glibc math unit", () => {
  const inputs = ["/pack/scr_lib.o", "/pack/scr_glibc_math.o", "/tmp/program.o"];
  const target = (platform: string, name: string) => ({ platform, name });
  expect(inputsWithoutLld(target("linux", "linux-x64-gnu"), inputs)).toEqual([
    "/pack/scr_lib.o",
    "/tmp/program.o",
  ]);
  expect(inputsWithoutLld(target("linux", "linux-x64-musl"), inputs)).toEqual(inputs);
  expect(inputsWithoutLld(target("linux", "linux-arm64-musl"), inputs)).toEqual(inputs);
  expect(inputsWithoutLld(target("darwin", "darwin-arm64"), inputs)).toEqual(inputs);
  expect(inputsWithoutLld(target("windows", "win32-x64-msvc"), inputs)).toEqual(inputs);
});

test.skipIf(process.platform === "win32")(
  "a program compiled for size folds equal functions on Linux where its driver finds lld",
  () => {
    const f = fixture();
    const defaultLinker = tool(join(f.llvm, "clang"));
    const env = { PATH: f.other };
    const folding = ["-fuse-ld=lld", "-Wl,--icf=safe"];
    tool(join(f.llvm, "ld.lld"));
    expect(foldingLinkerArgs({ platform: "linux", defaultLinker }, env)).toEqual(folding);
    // The macOS lld folds functions that are not equal.
    tool(join(f.llvm, "ld64.lld"));
    expect(foldingLinkerArgs({ platform: "darwin", defaultLinker }, env)).toEqual([]);
    expect(foldingLinkerArgs({ platform: "windows", defaultLinker: "zig" }, env)).toEqual([]);
    expect(foldingLinkerArgs({ platform: "linux", defaultLinker }, { ...env, SCRIPTC_LINKER: "cc" })).toEqual([]);
  },
);

const missing = (name: string): boolean => spawnSync(name, ["--version"]).status !== 0;

test.skipIf(missing("clang") || missing("ld.lld") || missing("llvm-nm"))(
  "functions that differ only in the variables they refer to stay apart in a folding link",
  () => {
    const { root } = fixture();
    const pairs = ["ad", "bc", "da", "cb", "ab", "cd", "ac", "bd", "aa", "bb"];
    writeFileSync(join(root, "pairs.c"), `#define HIDDEN __attribute__((visibility("hidden")))
HIDDEN int a = 1, b = 2, c = 3, d = 4;
#define PAIR(name, x, y) HIDDEN __attribute__((noinline)) int name(void) { __asm__ volatile("" : : "r"(&x), "r"(&y)); return x * 10 + y; }
${pairs.map((name) => `PAIR(${name}, ${name[0]}, ${name[1]})`).join("\n")}
PAIR(equal, a, d)
int sum(void) { return a++ + b++ + c++ + d++ + equal() + ${pairs.map((name) => `${name}()`).join(" + ")}; }
`);
    const run = (command: string, args: readonly string[]): string => {
      const result = spawnSync(command, args, { cwd: root, encoding: "utf8" });
      expect(result).toMatchObject({ status: 0, stderr: "" });
      return result.stdout;
    };
    for (const target of ["x86_64-linux-gnu", "aarch64-linux-gnu"]) {
      run("clang", ["-target", target, "-Oz", "-fPIC", "-faddrsig", "-ffunction-sections", "-fdata-sections", "-c", "pairs.c", "-o", "pairs.o"]);
      run("ld.lld", ["-shared", "--icf=safe", "pairs.o", "-o", "pairs.so"]);
      const at = new Map(run("llvm-nm", ["pairs.so"]).trim().split("\n").map((line) => line.trim().split(/\s+/)).map((f) => [f[2], f[0]]));
      expect(at.get("equal")).toBe(at.get("ad"));
      expect(new Set(pairs.map((name) => at.get(name))).size).toBe(pairs.length);
    }
  },
);
