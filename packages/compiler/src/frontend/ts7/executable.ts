// This file is part of this fork of scriptc (Apache-2.0); see MODIFICATIONS.md.
/* Which `tsc --api` server a build runs, kept apart from the session code (rpc-api.ts) so that the compiler's identity
 * (library/compiler-self-identity.ts) and the CLI's startup route can name the checker without loading the frontend.
 * First match wins:
 * - SCRIPTC_TS7_EXECUTABLE (a path);
 * - the project's own tsc-ts (the scriptc-compiled port of tsgo 7.0.2, which answers the same requests), found from the
 *   working directory as Node finds a package (`node_modules` upward); SCRIPTC_TS7_EXECUTABLE=tsgo skips it;
 * - this package's typescript (tsgo). */
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);

let packagedExecutable: string | null = null;
/** This package's typescript (tsgo), as its own launcher finds it. */
function packagedTsgo(): string {
  if (packagedExecutable === null) {
    const packageRoot = dirname(require.resolve("typescript/package.json"));
    const { default: getExePath } = require(join(packageRoot, "lib/getExePath.js")) as { default: () => string };
    packagedExecutable = getExePath();
  }
  return packagedExecutable;
}

let resolvedExecutable: string | null = null;
export function ts7Executable(): string {
  const named = process.env["SCRIPTC_TS7_EXECUTABLE"];
  if (named && named !== "tsgo") return named;
  // SCRIPTC_CHECKER=tsgo (checker-backend.ts) selects the packaged tsgo too.
  const tsgo = named === "tsgo" || process.env["SCRIPTC_CHECKER"] === "tsgo";
  if (!tsgo) resolvedExecutable ??= projectTscTs();
  return (tsgo ? "" : resolvedExecutable) || packagedTsgo();
}

/** The backend ts7Executable() runs (checker-backend.ts's default): tsc-ts when
 * a named executable or the project's own tsc-ts is the checker, else the
 * packaged tsgo, so the two answers agree on one executable. */
export function ts7ExecutableBackend(): "tsgo" | "tsc-ts" {
  const named = process.env["SCRIPTC_TS7_EXECUTABLE"];
  if (named && named !== "tsgo") return "tsc-ts";
  if (named === "tsgo" || process.env["SCRIPTC_CHECKER"] === "tsgo") return "tsgo";
  resolvedExecutable ??= projectTscTs();
  return resolvedExecutable ? "tsc-ts" : "tsgo";
}

/** tsc-ts's platform executable, found as its own launcher finds it (bin/tsc-ts.js over bin/platforms.js), or "". */
function projectTscTs(): string {
  try {
    const root = dirname(createRequire(join(process.cwd(), "noop.js")).resolve("tsc-ts/package.json"));
    const fromRoot = createRequire(join(root, "package.json"));
    const platforms = fromRoot(join(root, "bin/platforms.js")) as {
      hostPlatform(): string | undefined; packageName(platform: string): string; executableName(): string;
    };
    const platform = platforms.hostPlatform();
    if (platform === undefined) return "";
    const exe = join(dirname(fromRoot.resolve(`${platforms.packageName(platform)}/package.json`)), "lib", platforms.executableName());
    return existsSync(exe) ? exe : "";
  } catch {
    return "";
  }
}
