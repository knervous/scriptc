/* The files a native page program (`--browser` on the LLVM lane) reaches by URL, which whoever installs the executable
 * ships beside it: the program names them by their mapped file: URLs (sourcePathPrefixMap), and the host reads such a
 * URL under its document root. Lowering records them as it meets them:
 *
 *   - an asset-URL import (`import url from "./x.wasm?url"`), whatever the file is;
 *   - a WebAssembly module named by `new URL("./x.wasm", import.meta.url)`, whether the program fetches or reads it.
 *
 * Only what the program names is recorded: nothing is found by scanning folders (node_modules included). The compile
 * result lists them (`assets`), absolute and sorted; an executable restored from the build cache lists its stamp's. */

const assets = new Set<string>();

/** Starts a compile's list (index.ts clearCompileSessionCaches). */
export function resetProgramAssets(): void {
  assets.clear();
}

/** A file the program reaches by URL (absolute). */
export function recordProgramAsset(file: string): void {
  assets.add(file);
}

/** The files recorded since the compile started, sorted. */
export function programAssets(): string[] {
  return [...assets].sort();
}
