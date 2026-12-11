// This file was modified from scriptc (Apache-2.0); see MODIFICATIONS.md.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, realpathSync, statSync } from "node:fs";
import { join } from "node:path";

/** Environment variables consumed by clang, its linker/subtools, or the
 * platform SDK selection. They are implicit command-line inputs: changing one
 * must never reuse an artifact produced under the old toolchain posture. */
const TOOLCHAIN_ENV_KEYS: readonly string[] = [
  "COMPILER_PATH",
  "GCC_EXEC_PREFIX",
  "CPATH",
  "C_INCLUDE_PATH",
  "CPLUS_INCLUDE_PATH",
  "OBJC_INCLUDE_PATH",
  "OBJCPLUS_INCLUDE_PATH",
  "LIBRARY_PATH",
  "LD_LIBRARY_PATH",
  "LD_RUN_PATH",
  "DYLD_LIBRARY_PATH",
  "DYLD_FRAMEWORK_PATH",
  "DYLD_FALLBACK_LIBRARY_PATH",
  "DYLD_FALLBACK_FRAMEWORK_PATH",
  "SDKROOT",
  "DEVELOPER_DIR",
  "MACOSX_DEPLOYMENT_TARGET",
  "IPHONEOS_DEPLOYMENT_TARGET",
  "TVOS_DEPLOYMENT_TARGET",
  "WATCHOS_DEPLOYMENT_TARGET",
  "DRIVERKIT_DEPLOYMENT_TARGET",
  "XROS_DEPLOYMENT_TARGET",
  "CCC_OVERRIDE_OPTIONS",
  "CCC_ADD_ARGS",
  "CLANG_CONFIG_FILE_SYSTEM_DIR",
  "CLANG_CONFIG_FILE_USER_DIR",
  "CC",
  "CFLAGS",
  "CPPFLAGS",
  "LDFLAGS",
  "AR",
  "RANLIB",
  "CMAKE_GENERATOR",
  "CMAKE_TOOLCHAIN_FILE",
  "ZIG_LIB_DIR",
  "ZIG_LIBC",
  "SOURCE_DATE_EPOCH",
  "ZERO_AR_DATE",
  "LANG",
  "LC_ALL",
  "LC_CTYPE",
];

/** Toolchain variables whose values name mutable files/directories consumed
 * while compiling a TU (or can inject arbitrary compiler options). Hashing the
 * value is insufficient: a header, SDK, config, compiler helper, or loaded
 * dylib can change in place while the spelling remains stable. In that posture
 * neither complete artifacts nor per-TU runtime objects are safe to reuse.
 * Apple's two selection variables (SDKROOT, DEVELOPER_DIR) are not here: what
 * they select is identified instead (appleSelectionIdentity), and only a
 * selection that cannot be identified is treated as mutable. */
const MUTABLE_COMPILE_ENV_KEYS: readonly string[] = [
  "COMPILER_PATH",
  "GCC_EXEC_PREFIX",
  "CPATH",
  "C_INCLUDE_PATH",
  "CPLUS_INCLUDE_PATH",
  "OBJC_INCLUDE_PATH",
  "OBJCPLUS_INCLUDE_PATH",
  "LD_LIBRARY_PATH",
  "DYLD_LIBRARY_PATH",
  "DYLD_FRAMEWORK_PATH",
  "DYLD_FALLBACK_LIBRARY_PATH",
  "DYLD_FALLBACK_FRAMEWORK_PATH",
  "CCC_OVERRIDE_OPTIONS",
  "CCC_ADD_ARGS",
  "CLANG_CONFIG_FILE_SYSTEM_DIR",
  "CLANG_CONFIG_FILE_USER_DIR",
  // `zig cc` resolves its bundled headers/runtime through ZIG_LIB_DIR and a
  // caller-selected native libc description through ZIG_LIBC. Both values name
  // mutable compiler inputs whose contents can change behind a stable path.
  "ZIG_LIB_DIR",
  "ZIG_LIBC",
];

/** These variables only redirect link-time inputs. Runtime objects remain
 * reusable, but a complete executable could otherwise retain a library that
 * was rebuilt in place behind the same search-path spelling. */
const MUTABLE_LINK_ENV_KEYS: readonly string[] = ["LIBRARY_PATH", "LD_RUN_PATH"];

export interface ToolchainEnvironmentCachePolicy {
  completeArtifacts: boolean;
  runtimeObjects: boolean;
}

export function toolchainEnvironmentCachePolicy(
  env: NodeJS.ProcessEnv = process.env,
): ToolchainEnvironmentCachePolicy {
  const mutableCompileInput =
    MUTABLE_COMPILE_ENV_KEYS.some((name) => env[name] !== undefined) ||
    appleSelectionIdentity(env) === null;
  const mutableLinkInput = MUTABLE_LINK_ENV_KEYS.some((name) => env[name] !== undefined);
  return {
    completeArtifacts: !mutableCompileInput && !mutableLinkInput,
    runtimeObjects: !mutableCompileInput,
  };
}

export function toolchainEnvironmentFingerprint(env: NodeJS.ProcessEnv = process.env): string {
  const hash = createHash("sha256").update("toolchain-env-v2\0");
  for (const name of TOOLCHAIN_ENV_KEYS) {
    const value = env[name];
    const text: string = value ?? "";
    hash
      .update(name)
      .update(value === undefined ? "\0unset\0" : "\0set\0")
      .update(text)
      .update("\0");
  }
  hash.update("apple-selection\0").update(appleSelectionIdentity(env) ?? "<unidentified>");
  return hash.digest("hex");
}

/** Runs xcrun with the caller's selection variables and answers its one line, or null when it fails. */
export type XcrunProbe = (env: NodeJS.ProcessEnv, args: readonly string[]) => string | null;

const xcrunMemos = new Map<string, string | null>();
/** /usr/bin/xcrun itself, memoized per selection: the path it answers for a given SDKROOT, DEVELOPER_DIR and PATH stays
 * the same within a process; what is at that path is checked on every call (fileIdentity, sdkIdentity). */
const runXcrun: XcrunProbe = (env, args) => {
  const key = [env["SDKROOT"] ?? "\0", env["DEVELOPER_DIR"] ?? "\0", env["PATH"] ?? "\0", ...args].join("\x1f");
  if (xcrunMemos.has(key)) return xcrunMemos.get(key)!;
  const probe = spawnSync("/usr/bin/xcrun", args, { env, encoding: "utf8" });
  const answer = probe.status === 0 ? (probe.stdout ?? "").trim() || null : null;
  xcrunMemos.set(key, answer);
  return answer;
};

/** The tools a developer folder selects through the /usr/bin shims: the C and C++ driver (clang) and what builds and
 * archives native objects. */
const SELECTED_TOOLS = ["clang", "ld", "ar", "ranlib", "libtool"];

/** What Apple's selection variables select, identified so that a build under them can be cached as the default
 * selection is (its compiler, headers and link inputs are traced and keyed elsewhere):
 *   SDKROOT, or the SDK the developer folder selects: its real path, and its SDKSettings.json's file identity and
 *     bytes (an SDK updated in place gets new settings, or at least a new file);
 *   DEVELOPER_DIR: its real path, and the file identity of each tool it selects (xcrun --find).
 * "" when neither variable is set; null when what they select cannot be identified (not macOS, an SDKROOT that is not
 * an SDK, a tool xcrun does not find): then they stay mutable inputs and nothing is reused. */
export function appleSelectionIdentity(env: NodeJS.ProcessEnv = process.env, xcrun: XcrunProbe = runXcrun): string | null {
  const sdkroot = env["SDKROOT"], developerDir = env["DEVELOPER_DIR"];
  if (sdkroot === undefined && developerDir === undefined) return "";
  if (process.platform !== "darwin" && xcrun === runXcrun) return null;
  const parts = ["apple-selection-v1"];
  const sdk = sdkroot ?? xcrun(env, ["--show-sdk-path"]);
  const sdkId = sdk === null ? null : sdkIdentity(sdk);
  if (sdkId === null) return null;
  parts.push(`sdk\0${sdkroot === undefined ? "selected" : "named"}\0${sdkId}`);
  if (developerDir !== undefined) {
    const dir = realOrNull(developerDir);
    if (dir === null) return null;
    parts.push(`developer-dir\0${dir}`);
    for (const tool of SELECTED_TOOLS) {
      const found = xcrun(env, ["--find", tool]);
      const id = found === null ? null : fileIdentity(found);
      if (id === null) return null;
      parts.push(`${tool}\0${id}`);
    }
  }
  return createHash("sha256").update(parts.join("\0\0")).digest("hex");
}

function realOrNull(path: string): string | null {
  try {
    return realpathSync(path);
  } catch {
    return null;
  }
}

/** A file's real path and inode metadata: ctime catches a replacement that keeps size and mtime. */
function fileIdentity(path: string): string | null {
  const real = realOrNull(path);
  if (real === null) return null;
  try {
    const info = statSync(real);
    if (!info.isFile()) return null;
    return [real, info.dev, info.ino, info.size, info.mtimeMs, info.ctimeMs].join("\0");
  } catch {
    return null;
  }
}

const settingsDigests = new Map<string, string>();
/** An SDK folder's real path with its SDKSettings.json's identity and digest; null when it has none (not an SDK). */
function sdkIdentity(sdk: string): string | null {
  const root = realOrNull(sdk);
  if (root === null) return null;
  const settings = join(root, "SDKSettings.json");
  const id = fileIdentity(settings);
  if (id === null) return null;
  let digest = settingsDigests.get(id);
  if (digest === undefined) {
    try {
      digest = createHash("sha256").update(readFileSync(settings)).digest("hex");
    } catch {
      return null;
    }
    settingsDigests.set(id, digest);
  }
  return [root, id, digest].join("\0");
}
