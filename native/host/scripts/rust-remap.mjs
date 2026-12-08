// The build machine's paths out of the host's archives. rustc writes source paths into the code it emits (a panic's
// location, the debug info's file names): the Cargo home's registry and git checkouts, the toolchain's library sources,
// this checkout (vendored forks), and the target folder (build scripts' generated files) where CARGO_TARGET_DIR puts it
// elsewhere. Stripping the linked program removes symbols, not those strings. remapRustflags gives cargo an environment
// whose rustflags map each to a fixed name, as `--remap-path-prefix` does, so an archive (and every program linked with
// it) names no user and no folder.
//
// Cargo's own `trim-paths` profile option does this, but it is not stable yet (Cargo 1.99). The flags join any the
// caller set (CARGO_ENCODED_RUSTFLAGS, else RUSTFLAGS). They are the same on every build of a machine, so cargo's cache
// holds across builds made through this; a bare `cargo build` without them rebuilds.
import { execFileSync } from "node:child_process";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const hostRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = resolve(hostRoot, "../..");

/** The `[from, to]` pairs: the most specific first (rustc applies the last flag that matches, so they are passed in
 * reverse). */
export function rustRemaps(env = process.env) {
  const cargoHome = env.CARGO_HOME || join(homedir(), ".cargo");
  const sysroot = execFileSync("rustc", ["--print", "sysroot"], { env, encoding: "utf8" }).trim();
  return [
    [join(cargoHome, "registry", "src"), "/cargo/registry"],
    [join(cargoHome, "git", "checkouts"), "/cargo/git"],
    [cargoHome, "/cargo"],
    [sysroot, "/rustc"],
    ...(env.CARGO_TARGET_DIR ? [[resolve(hostRoot, env.CARGO_TARGET_DIR), "/target"]] : []),
    [repoRoot, "/scriptw"],
  ];
}

/** `env` with the remap flags added to cargo's rustflags. */
export function remapRustflags(env = process.env) {
  const prior = env.CARGO_ENCODED_RUSTFLAGS !== undefined
    ? env.CARGO_ENCODED_RUSTFLAGS.split("\x1f").filter(Boolean)
    : (env.RUSTFLAGS ?? "").split(/\s+/).filter(Boolean);
  const flags = [...prior, ...rustRemaps(env).reverse().map(([from, to]) => `--remap-path-prefix=${from}=${to}`)];
  // CARGO_ENCODED_RUSTFLAGS wins over RUSTFLAGS, whose flags it now holds.
  const out = { ...env, CARGO_ENCODED_RUSTFLAGS: flags.join("\x1f") };
  delete out.RUSTFLAGS;
  return out;
}
