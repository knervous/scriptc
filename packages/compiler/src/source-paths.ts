/** A list of `[from, to]` source path prefixes (CompileBaseOptions.sourcePathPrefixMap). */
export type SourcePathPrefixMap = readonly (readonly [string, string])[];

/** Source paths as runtime text shows them, by file (CompileBaseOptions.sourceTextRoot): a file under `root` by its path
 * from there, any other as `external-<hash>/` and its path from the folder that holds its `node_modules`, else from its
 * package's parent, else its folder. The hash keeps two such folders apart without naming them. */
export function sourceTextPaths(root: string, hasPackage: (folder: string) => boolean): (file: string) => string {
  const slashed = (p: string): string => p.replaceAll("\\", "/");
  const base = slashed(root).replace(/\/+$/, "") + "/";
  const same = /^[A-Za-z]:/.test(base) ? (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase() : (a: string, b: string): boolean => a === b;
  const known = new Map<string, string>();
  const outside = (path: string): string => {
    const packages = path.indexOf("/node_modules/");
    let folder = packages >= 0 ? path.slice(0, packages) : path.slice(0, path.lastIndexOf("/"));
    if (packages < 0) {
      for (let dir = folder; dir.includes("/"); dir = dir.slice(0, dir.lastIndexOf("/"))) if (hasPackage(dir)) { folder = dir.slice(0, dir.lastIndexOf("/")); break; }
    }
    let hash = 0x811c9dc5;
    for (let i = 0; i < folder.length; i++) hash = Math.imul(hash ^ folder.charCodeAt(i), 0x01000193);
    return `external-${(hash >>> 0).toString(16).padStart(8, "0")}${path.slice(folder.length)}`;
  };
  return (file) => {
    let text = known.get(file);
    if (text === undefined) {
      const path = slashed(file);
      text = same(path.slice(0, base.length), base) ? path.slice(base.length) : /^(?:\/|[A-Za-z]:\/)/.test(path) ? outside(path) : file;
      known.set(file, text);
    }
    return text;
  };
}

/** A source path as runtime text shows it (stack frames, refusal and fence messages), remapped the way a C
 * compiler's `-ffile-prefix-map` remaps `__FILE__`: the first `[from, to]` whose `from` is a prefix of the path
 * (compared with `/` separators, and case-insensitively when `from` starts with a drive letter) is replaced by `to`.
 * An unmatched path, or an empty map, gives the path unchanged. */
export function remapSourcePath(file: string, map: SourcePathPrefixMap): string {
  if (map.length === 0) return file;
  const path = file.replaceAll("\\", "/");
  for (const [from, to] of map) {
    const prefix = from.replaceAll("\\", "/");
    if (prefix === "") continue;
    const head = path.slice(0, prefix.length);
    if (/^[A-Za-z]:/.test(prefix) ? head.toLowerCase() === prefix.toLowerCase() : head === prefix) return to + path.slice(prefix.length);
  }
  return file;
}
