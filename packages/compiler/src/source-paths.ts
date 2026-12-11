/** A list of `[from, to]` source path prefixes (CompileBaseOptions.sourcePathPrefixMap). */
export type SourcePathPrefixMap = readonly (readonly [string, string])[];

/** Source paths as runtime text shows them, by file (CompileBaseOptions.sourceTextRoot): a file under `root` (as given, or
 * as its real path: a package's files arrive by their real paths, the entry by the path it was given, and macOS's /var
 * is /private/var) by its path from there, any other as `external-<hash>/` and its path from the folder that holds its
 * `node_modules`, else from its package's parent, else its folder. The hash, of that folder's path from the root's real
 * path (`../vendor`), keeps two such folders apart without naming them, and is the same on every machine that has the
 * same layout: nothing absolute goes into it. */
export function sourceTextPaths(root: string, hasPackage: (folder: string) => boolean, real: string = root): (file: string) => string {
  const slashed = (p: string): string => p.replaceAll("\\", "/");
  const bases = [...new Set([root, real].map((r) => slashed(r).replace(/\/+$/, "") + "/"))];
  const same = /^[A-Za-z]:/.test(bases[0]!) ? (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase() : (a: string, b: string): boolean => a === b;
  const known = new Map<string, string>();
  const outside = (path: string): string => {
    const packages = path.indexOf("/node_modules/");
    let folder = packages >= 0 ? path.slice(0, packages) : path.slice(0, path.lastIndexOf("/"));
    if (packages < 0) {
      for (let dir = folder; dir.includes("/"); dir = dir.slice(0, dir.lastIndexOf("/"))) if (hasPackage(dir)) { folder = dir.slice(0, dir.lastIndexOf("/")); break; }
    }
    const fromRoot = relativePath(slashed(real), folder, same);
    let hash = 0x811c9dc5;
    for (let i = 0; i < fromRoot.length; i++) hash = Math.imul(hash ^ fromRoot.charCodeAt(i), 0x01000193);
    return `external-${(hash >>> 0).toString(16).padStart(8, "0")}${path.slice(folder.length)}`;
  };
  return (file) => {
    let text = known.get(file);
    if (text === undefined) {
      const path = slashed(file);
      const base = bases.find((b) => same(path.slice(0, b.length), b));
      text = base !== undefined ? path.slice(base.length) : /^(?:\/|[A-Za-z]:\/)/.test(path) ? outside(path) : file;
      known.set(file, text);
    }
    return text;
  };
}

/** `to` from `from` (both absolute, `/` separators), as `..` steps and names: no file system and no node:path here
 * (this module reaches the browser host through browser-target.ts). */
function relativePath(from: string, to: string, same: (a: string, b: string) => boolean): string {
  const a = from.split("/").filter(Boolean), b = to.split("/").filter(Boolean);
  let common = 0;
  while (common < a.length && common < b.length && same(a[common]!, b[common]!)) common++;
  return [...a.slice(common).map(() => ".."), ...b.slice(common)].join("/");
}

/** A source path as runtime text shows it (stack frames, refusal and fence messages), remapped the way a C
 * compiler's `-ffile-prefix-map` remaps `__FILE__`: the first `[from, to]` whose `from` is a prefix of the path
 * (compared with `/` separators, and case-insensitively when `from` starts with a drive letter) is replaced by `to`.
 * An unmatched path, or an empty map, gives the path unchanged. */
export function remapSourcePath(file: string, map: SourcePathPrefixMap): string {
  return matchSourcePath(file, map) ?? file;
}

/** remapSourcePath's answer when an entry of `map` covers `file`, else null. */
function matchSourcePath(file: string, map: SourcePathPrefixMap): string | null {
  const path = file.replaceAll("\\", "/");
  for (const [from, to] of map) {
    const prefix = from.replaceAll("\\", "/");
    if (prefix === "") continue;
    const head = path.slice(0, prefix.length);
    if (/^[A-Za-z]:/.test(prefix) ? head.toLowerCase() === prefix.toLowerCase() : head === prefix) return to + path.slice(prefix.length);
  }
  return null;
}

/** Source paths as the program names its files by URL (`import.meta.url`, `import.meta.filename`, asset URLs) and the host
 * finds them by: remapSourcePath's. With a text root (CompileBaseOptions.sourceTextRoot) that an entry of `map` covers, a
 * file no entry covers is named as runtime text names it (sourceTextPaths: `external-<hash>/` and its path from the
 * folder around its package) under the root's mapped path, so a source outside every mapped folder (a library beside
 * the project) does not put the build machine's folders into the program either. */
export function sourceSitePaths(map: SourcePathPrefixMap, root: string | null, hasPackage: (folder: string) => boolean, real: string | null = root): (file: string) => string {
  const site = root === null ? null : matchSourcePath(root.replace(/[\\/]+$/, "") + "/", map);
  if (site === null) return (file) => remapSourcePath(file, map);
  const text = sourceTextPaths(root!, hasPackage, real ?? root!);
  return (file) => {
    const mapped = matchSourcePath(file, map);
    if (mapped !== null) return mapped;
    const named = text(file);
    return named === file ? file : site.replace(/\/+$/, "") + "/" + named;
  };
}
