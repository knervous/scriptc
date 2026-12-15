/* project-gen's scope: the part of a large program one run works on. `include` and `exclude` are path prefixes from the
 * project's root, with forward slashes (`src/ui/`, a folder and everything under it; `src/main.ts`, one file). The
 * record build always compiles the whole program; the scope says which sites are decided and written, which files the
 * migration assistant may edit or copy, and which dynamic sites its edits are judged by (profile/assistant.ts).
 *
 * The report page picks a scope from a tree of the program's files (report-html.ts): `selectionPrefixes` turns the files
 * checked there into the fewest prefixes, and the page runs this function's own source, so it is self-contained. */

export interface Scope { include?: readonly string[]; exclude?: readonly string[] }

/** Whether a project-relative path is in the scope: under an `include` prefix (any, when there is none) and under no
 * `exclude` prefix. */
export function inScope(path: string, scope: Scope | undefined): boolean {
  const p = path.split("\\").join("/");
  return (!scope?.include?.length || scope.include.some((x) => p.startsWith(x))) && !scope?.exclude?.some((x) => p.startsWith(x));
}

/** The fewest prefixes that choose `chosen` among `paths` (files, project-relative): a folder all of whose files are chosen
 * is its own prefix (`dir/`), else its chosen files and folders are. Every path chosen: [] (the whole program, no
 * `include`). Self-contained: the report page runs its source. */
export function selectionPrefixes(paths: readonly string[], chosen: readonly string[]): string[] {
  const want = new Set(chosen);
  if (paths.every((p) => want.has(p))) return [];
  interface Folder { files: string[]; folders: Map<string, Folder> }
  const root: Folder = { files: [], folders: new Map() };
  for (const path of paths) {
    const parts = path.split("/");
    let at = root;
    for (const part of parts.slice(0, -1)) {
      let next = at.folders.get(part);
      if (!next) at.folders.set(part, next = { files: [], folders: new Map() });
      at = next;
    }
    at.files.push(path);
  }
  const all = (f: Folder): boolean => f.files.every((p) => want.has(p)) && [...f.folders.values()].every(all);
  const out: string[] = [];
  const walk = (f: Folder, prefix: string): void => {
    for (const [name, sub] of [...f.folders].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
      if (all(sub)) out.push(`${prefix}${name}/`);
      else walk(sub, `${prefix}${name}/`);
    }
    for (const p of [...f.files].sort()) if (want.has(p)) out.push(p);
  };
  walk(root, "");
  return out;
}

/** One file of the tree, and its counts (the report's: dynamic sites, sites, edits, fences; the project-gen app's: untyped
 * functions, dynamic sites, refusals). */
export interface ScopeFile { file: string; [count: string]: string | number }
/** A folder of the tree: its prefix (`src/ui/`), what it holds, every file under it, and its files' counts added up. */
export interface ScopeFolder { name: string; path: string; folders: ScopeFolder[]; files: ScopeFile[]; under: string[]; totals: Record<string, number> }

/** The report's tree of files, as an editor's explorer shows one: folders first, then files, by name; a folder whose only
 * content is one folder is shown as one (`src/ui/panels`). Self-contained: the report page runs its source. */
export function scopeTree(rows: readonly ScopeFile[]): ScopeFolder {
  const make = (name: string, path: string): ScopeFolder => ({ name, path, folders: [], files: [], under: [], totals: {} });
  const root = make("", "");
  for (const row of rows) {
    const parts = row.file.split("/");
    let at = root;
    for (const part of parts.slice(0, -1)) {
      let next = at.folders.find((f) => f.name === part);
      if (!next) at.folders.push(next = make(part, `${at.path}${part}/`));
      at = next;
    }
    at.files.push(row);
  }
  const settle = (f: ScopeFolder): void => {
    for (const sub of f.folders) settle(sub);
    // A chain of folders that hold nothing but one folder reads as one.
    f.folders = f.folders.map((sub) => {
      let s = sub;
      while (s.files.length === 0 && s.folders.length === 1) { const only = s.folders[0]!; s = { ...only, name: `${s.name}/${only.name}` }; }
      return s;
    });
    f.folders.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    f.files.sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0));
    f.under = [...f.folders.flatMap((s) => s.under), ...f.files.map((x) => x.file)];
    for (const x of [...f.folders.map((s) => s.totals), ...f.files]) for (const [k, v] of Object.entries(x)) if (typeof v === "number") f.totals[k] = (f.totals[k] ?? 0) + v;
  };
  settle(root);
  return root;
}
