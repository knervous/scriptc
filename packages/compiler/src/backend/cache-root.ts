// This file was modified from scriptc (Apache-2.0); see MODIFICATIONS.md.
import { AsyncLocalStorage } from "node:async_hooks";
import { homedir } from "node:os";
import { resolve } from "node:path";

/** A compile's own build-cache settings (the `cacheDir` and `cacheMaxMb`
 * compile options), which take the place of `SCRIPTC_CACHE_DIR` and
 * `SCRIPTC_CACHE_MAX_MB` for everything that compile does. */
export interface BuildCacheSettings {
  /** The build-cache directory; "" turns the persistent caches off. */
  dir?: string;
  /** The cache's size cap in megabytes. */
  maxMb?: number;
}

const buildCacheScope = new AsyncLocalStorage<BuildCacheSettings>();

/** Run `task` with `settings` in force for the build caches it reaches. */
export function withBuildCacheSettings<T>(settings: BuildCacheSettings, task: () => T): T {
  if (settings.dir === undefined && settings.maxMb === undefined) return task();
  return buildCacheScope.run({ ...buildCacheScope.getStore(), ...settings }, task);
}

/** The build-cache directory a compile option or `SCRIPTC_CACHE_DIR` names. */
function configuredCacheDir(env: NodeJS.ProcessEnv): string | undefined {
  const scoped = env === process.env ? buildCacheScope.getStore()?.dir : undefined;
  return scoped ?? env["SCRIPTC_CACHE_DIR"];
}

/** Whether the cache directory was named (by the `cacheDir` option or
 * `SCRIPTC_CACHE_DIR`) rather than the platform default, which alone is
 * hardened to private mode. */
export function buildCacheDirConfigured(): boolean {
  return configuredCacheDir(process.env) !== undefined;
}

/** The cap in megabytes a compile option or `SCRIPTC_CACHE_MAX_MB` sets, as text; undefined for the default. */
export function buildCacheCapSetting(): string | undefined {
  const scoped = buildCacheScope.getStore()?.maxMb;
  return scoped === undefined ? process.env["SCRIPTC_CACHE_MAX_MB"] : String(scoped);
}

/** Resolve the build cache without touching the filesystem. Exported from this
 * internal module so its platform and override behavior can be pinned directly. */
export function resolveBuildCacheRoot(
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
  userHome: string = homedir(),
): string | null {
  if (env["SCRIPTC_NO_CACHE"] === "1") return null;
  const configured = configuredCacheDir(env);
  if (configured !== undefined) return configured === "" ? null : resolve(configured);

  const xdg = env["XDG_CACHE_HOME"];
  if (xdg !== undefined && xdg !== "") return resolve(xdg, "scriptc", "build");
  if (platform === "win32") {
    const local = env["LOCALAPPDATA"];
    if (local !== undefined && local !== "") return resolve(local, "scriptc", "cache", "build");
  }
  return platform === "darwin"
    ? resolve(userHome, "Library", "Caches", "scriptc", "build")
    : resolve(userHome, ".cache", "scriptc", "build");
}

/** Resolve the compiler-level store without touching the filesystem. It holds
 * what a build derives from installed files alone, such as the runtime pack's
 * selection and the link driver's job, so every build on this machine shares
 * it. It follows the build cache's hard disable but not its location: a build
 * with an empty build cache still reads what an earlier build derived.
 * `SCRIPTC_STATE_DIR` overrides the location. */
export function resolveCompilerStateRoot(
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
  userHome: string = homedir(),
): string | null {
  if (env["SCRIPTC_NO_CACHE"] === "1") return null;
  // An explicitly empty build cache asks for no persistent cache at all.
  if (configuredCacheDir(env) === "") return null;
  const configured = env["SCRIPTC_STATE_DIR"];
  if (configured !== undefined) return configured === "" ? null : resolve(configured);

  const xdg = env["XDG_CACHE_HOME"];
  if (xdg !== undefined && xdg !== "") return resolve(xdg, "scriptc", "compiler");
  if (platform === "win32") {
    const local = env["LOCALAPPDATA"];
    if (local !== undefined && local !== "") return resolve(local, "scriptc", "cache", "compiler");
  }
  return platform === "darwin"
    ? resolve(userHome, "Library", "Caches", "scriptc", "compiler")
    : resolve(userHome, ".cache", "scriptc", "compiler");
}
