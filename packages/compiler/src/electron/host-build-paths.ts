/** The host's build machine in an executable. The host's archives are compiled with their source paths remapped
 * (native/host/scripts/rust-remap.mjs), so no program linked with them names a user or a folder. An archive compiled with
 * another checkout's flags, or by a bare `cargo build`, still holds them: the packaging step says so.
 *
 * Only the host's own paths count there (the Cargo home, the Rust toolchain, the host's sources and build output). The
 * program's own text names its sources from the project's root (CompileBaseOptions.sourceTextRoot), so a path of the
 * program's under the home folder is a URL or a setting the build put there: appBuildPaths finds those. */

const HOST_FOLDER = /\/(?:\.cargo|\.rustup|native\/host)\//;

/** Debug entries of a development build that is not stripped, not strings of the program: `libhost.a(part.o)`, an object
 * file, a C file's folder with its last `/`. */
const DEBUG_ENTRY = /\.a\([^)]*\.o\)?$|\.o$|\/$/;

/** The distinct absolute paths under `home` in `program` that `wanted` takes, at most `limit`. */
function pathsUnder(program: Buffer, home: string, limit: number, wanted: (path: string) => boolean): string[] {
  const found = new Set<string>();
  if (home.length < 2) return [];
  const start = Buffer.from(home.endsWith("/") ? home : `${home}/`);
  for (let at = program.indexOf(start); at >= 0 && found.size < limit; at = program.indexOf(start, at + start.length)) {
    let end = at;
    while (end < program.length && end - at < 1024 && program[end]! > 0x20 && program[end]! < 0x7f) end++;
    // Rust keeps its strings without an end mark: a path runs to its file's extension.
    const path = /^.*?\.rs|^.*/.exec(program.toString("latin1", at, end))![0];
    if (!DEBUG_ENTRY.test(path) && wanted(path)) found.add(path);
  }
  return [...found];
}

/** The paths that come from building the host. */
export const hostBuildPaths = (program: Buffer, home: string, limit = 5): string[] => pathsUnder(program, home, limit, (path) => HOST_FOLDER.test(path));

/** The program's own: what its sources, settings and URLs name on the machine that built it. */
export const appBuildPaths = (program: Buffer, home: string, limit = 1000): string[] => pathsUnder(program, home, limit, (path) => !HOST_FOLDER.test(path));
