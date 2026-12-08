// This file was modified from scriptc (Apache-2.0); see MODIFICATIONS.md.
import { realpathSync, statSync } from "node:fs";
import { basename, delimiter, dirname, isAbsolute, join, resolve } from "node:path";

function isFile(path: string): boolean {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

/** The executable `command` names: a path, or the first match on PATH. */
export function resolveCommandFile(
  command: string,
  env: NodeJS.ProcessEnv = process.env,
): string | null {
  if (command.includes("/")) return isFile(command) ? resolve(command) : null;
  for (const directory of (env["PATH"] ?? "/usr/bin:/bin").split(delimiter)) {
    const candidate = join(directory || ".", command);
    if (isFile(candidate)) return isAbsolute(candidate) ? candidate : resolve(candidate);
  }
  return null;
}

/**
 * The ld.lld that `-fuse-ld=lld` selects for the compiler driver `driver`:
 * in the directory of the driver's executable (where clang looks first) or
 * on PATH. Linking still falls back to the driver's default linker when a
 * link with lld fails. `name` is ld64.lld for a Darwin link.
 */
export function resolvedLldFile(
  driver: string,
  env: NodeJS.ProcessEnv = process.env,
  name: "ld.lld" | "ld64.lld" = "ld.lld",
): string | null {
  const file = resolveCommandFile(driver, env);
  if (file === null) return null;
  try {
    for (const directory of new Set([dirname(file), dirname(realpathSync(file))])) {
      const candidate = join(directory, name);
      if (isFile(candidate)) return candidate;
    }
  } catch {
    return null;
  }
  return resolveCommandFile(name, env);
}

/** Whether the compiler driver `driver` finds ld.lld for `-fuse-ld=lld`. */
export function driverFindsLld(driver: string, env: NodeJS.ProcessEnv = process.env): boolean {
  return resolvedLldFile(driver, env) !== null;
}

/** `-fuse-ld=lld` for Linux links whose driver finds ld.lld. */
export function lldLinkerArgs(
  platform: string,
  driver: string,
  env: NodeJS.ProcessEnv = process.env,
): string[] {
  return platform === "linux" && env["SCRIPTC_LINKER"] === undefined && driverFindsLld(driver, env)
    ? ["-fuse-ld=lld"]
    : [];
}

/**
 * The lld link of a program compiled for size (`smallCode`), or none where
 * the driver finds no lld: functions with the same code become one. Only
 * functions whose address the program cannot compare fold (`--icf=safe`),
 * which lld reads from the objects' address-significance tables; the
 * program's objects have one when this answers (`addressSignificance`), and
 * the runtime's and the host's functions keep their addresses. Linux only.
 * The macOS lld (seen in 23.1.5) also folds functions that differ only in
 * which variables they refer to: of `a * 10 + d` and `b * 10 + c` one is
 * left, with `safe` as with `all`. The targets zig links are left out: its
 * driver takes no such option.
 */
export function foldingLinkerArgs(
  target: { readonly platform: string; readonly defaultLinker: string },
  env: NodeJS.ProcessEnv = process.env,
): string[] {
  if (env["SCRIPTC_LINKER"] !== undefined || target.defaultLinker === "zig") return [];
  if (target.platform !== "linux") return [];
  return resolvedLldFile(target.defaultLinker, env) === null ? [] : ["-fuse-ld=lld", "-Wl,--icf=safe"];
}

/**
 * The link inputs for a Linux link without lld. The runtime's
 * scr_glibc_math.c defines glibc's floor, fmod, frexp and a few others as
 * hidden functions so that a program calling no other libm function starts
 * without libm.so. That works with lld, which garbage-collects the unused
 * definitions and decides `--as-needed` from the live code. GNU ld decides
 * `--as-needed` before section GC, so the runtime's unreachable code keeps
 * libm needed, and it keeps every regular definition of a name that a needed
 * shared library also defines, hidden or not: the unit would add all of its
 * code to every executable and save nothing. Its functions answer what
 * glibc's do, so linking glibc's own instead is equivalent. A musl
 * executable is static and has no libm.so to keep needed, so its links keep
 * the unit, which replaces the libc's slower definitions there.
 */
export function inputsWithoutLld(
  target: { readonly platform: string; readonly name: string },
  inputs: readonly string[],
): string[] {
  return target.platform === "linux" && !target.name.endsWith("-musl")
    ? inputs.filter((input) => basename(input) !== "scr_glibc_math.o")
    : [...inputs];
}
