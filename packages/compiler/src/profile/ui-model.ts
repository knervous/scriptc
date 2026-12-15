/* The project-gen app's pure parts (profile/ui-page.ts). The page runs each function's own source, as the report runs
 * scope.ts's, so each is self-contained: no imports, no module constants, nothing but its arguments and the built-ins.
 *
 *   treeRows       the scope tree's rows as the page shows them: open folders, a filter, a sort, each row's share
 *   checkedUnder   how many files under each folder are checked (a folder's checkbox: all, none or mixed)
 *   treeKey        the tree's keyboard: arrows move, Left and Right close and open, Space checks
 *   lineDiff       a source and its typed copy, line by line (Myers' diff), with both line numbers
 *   diffParts      that diff as hunks with a few lines of context, the unchanged runs between them collapsed
 *   splitRows      a hunk side by side: removed and added lines paired
 *   inlineSpan     what changed within a paired line: the common start and end
 *   checkDelta     two dry runs of the program (before the run, and with the overlay) compared, in all and in a part */
import type { ScopeFile, ScopeFolder } from "./scope.js";

/** A column of the scope tree, to sort by. */
export type TreeSort = "name" | "untyped" | "dynamic" | "refused" | "functions";

/** One row the tree shows. */
export interface TreeRow {
  /** A folder's prefix (`src/ui/`), or a file's path. */
  path: string;
  name: string;
  folder: boolean;
  depth: number;
  open: boolean;
  /** Its folder's row (-1 at the top); its place among the rows that folder shows (from 1), and how many those are. */
  parent: number;
  pos: number;
  size: number;
  /** Its dynamic sites as a share of its folder's, 0 to 1. */
  share: number;
  node: ScopeFolder | ScopeFile;
}

export interface TreeRowOptions {
  /** The folders shown open, by path; with `invert`, the folders shown closed (a search opens every folder). */
  open: ReadonlySet<string>;
  invert?: boolean;
  sort: TreeSort;
  desc: boolean;
  /** The files to show; a folder with none of them is left out. Null: every file. */
  keep?: ((file: ScopeFile) => boolean) | null;
}

/** The rows of a scope tree (scope.ts's scopeTree) that are shown: a folder's rows follow it while it is open. Sorted by
 * name, folders come first, as in an editor's explorer; sorted by a count, folders and files mix, the larger first when
 * `desc`, ties in name order. */
export function treeRows(root: ScopeFolder, o: TreeRowOptions): TreeRow[] {
  const keep = o.keep ?? null, shown = new Map<string, number>();
  const isFolder = (x: ScopeFolder | ScopeFile): x is ScopeFolder => Array.isArray((x as ScopeFolder).under);
  const count = (f: ScopeFolder): number => {
    let c = 0;
    for (const s of f.folders) c += count(s);
    for (const x of f.files) if (keep!(x)) c++;
    shown.set(f.path, c);
    return c;
  };
  if (keep) count(root);
  const value = (x: ScopeFolder | ScopeFile, k: string): number => {
    const v = isFolder(x) ? x.totals[k] : x[k];
    return typeof v === "number" ? v : 0;
  };
  const rows: TreeRow[] = [];
  const walk = (f: ScopeFolder, depth: number, parent: number): void => {
    const folders = keep ? f.folders.filter((s) => (shown.get(s.path) ?? 0) > 0) : f.folders.slice();
    const files = keep ? f.files.filter((x) => keep(x)) : f.files.slice();
    let kids: (ScopeFolder | ScopeFile)[];
    if (o.sort === "name") kids = o.desc ? [...folders.reverse(), ...files.reverse()] : [...folders, ...files];
    else {
      const k = o.sort;
      kids = [...folders, ...files].sort((a, b) => (o.desc ? value(b, k) - value(a, k) : value(a, k) - value(b, k)));
    }
    const total = value(f, "dynamic");
    kids.forEach((x, i) => {
      const folder = isFolder(x), path = folder ? x.path : String(x.file);
      const name = folder ? x.name : path.slice(path.lastIndexOf("/") + 1);
      const open = folder && (o.invert ? !o.open.has(path) : o.open.has(path));
      rows.push({ path, name, folder, depth, open, parent, pos: i + 1, size: kids.length, share: total > 0 ? value(x, "dynamic") / total : 0, node: x });
      if (open) walk(x as ScopeFolder, depth + 1, rows.length - 1);
    });
  };
  walk(root, 0, -1);
  return rows;
}

/** How many of the files under each folder of a scope tree are checked, by the folder's path (the whole tree: ""). */
export function checkedUnder(root: ScopeFolder, checked: ReadonlySet<string>): Map<string, number> {
  const on = new Map<string, number>();
  const walk = (f: ScopeFolder): number => {
    let c = 0;
    for (const s of f.folders) c += walk(s);
    for (const x of f.files) if (checked.has(String(x.file))) c++;
    on.set(f.path, c);
    return c;
  };
  walk(root);
  return on;
}

/** What a key does in the tree, at row `at` of `rows` (treeRows'), `page` rows to a screen: Up and Down, Home and End,
 * Page Up and Page Down move; Right opens a closed folder, or moves into an open one; Left closes an open folder, or
 * moves to the row's folder; Space checks or unchecks the row; Enter opens or closes a folder and checks a file. Null:
 * the key does nothing here. */
export function treeKey(key: string, rows: readonly { folder: boolean; open: boolean; parent: number }[], at: number, page: number): { kind: "move" | "toggle" | "expand" | "collapse"; at: number } | null {
  const last = rows.length - 1;
  if (last < 0) return null;
  const move = (to: number): { kind: "move"; at: number } => ({ kind: "move", at: Math.max(0, Math.min(to, last)) });
  const moves = ["ArrowDown", "ArrowUp", "Home", "End", "PageDown", "PageUp"];
  if (at < 0 || at > last) return key === "End" ? move(last) : moves.includes(key) ? move(0) : null;
  const row = rows[at]!;
  switch (key) {
    case "ArrowDown": return move(at + 1);
    case "ArrowUp": return move(at - 1);
    case "Home": return move(0);
    case "End": return move(last);
    case "PageDown": return move(at + Math.max(1, page));
    case "PageUp": return move(at - Math.max(1, page));
    case "ArrowRight":
      if (!row.folder) return null;
      if (!row.open) return { kind: "expand", at };
      return at < last && rows[at + 1]!.parent === at ? move(at + 1) : null;
    case "ArrowLeft":
      if (row.folder && row.open) return { kind: "collapse", at };
      return row.parent >= 0 ? move(row.parent) : null;
    case " ": case "Spacebar": return { kind: "toggle", at };
    case "Enter": return row.folder ? { kind: row.open ? "collapse" : "expand", at } : { kind: "toggle", at };
    default: return null;
  }
}

/** A line of a diff: kept (c), removed (d) or added (a), with its line number as written (`a`) and in the copy (`b`),
 * 0 on the side it is not on. */
export interface DiffLine { k: "c" | "d" | "a"; text: string; a: number; b: number }

/** A text and its copy, line by line: Myers' diff (the fewest lines removed and added) after the common start and end,
 * each run of changes written as its removed lines, then its added ones. Past `limit` differences the middle is
 * written as removed, then added. */
export function lineDiff(before: string, after: string, limit = 2500): DiffLine[] {
  const lines = (t: string): string[] => { const l = t.split(/\r?\n/); if (l.length > 1 && l[l.length - 1] === "") l.pop(); return l; };
  const x = lines(before), y = lines(after);
  let s = 0;
  while (s < x.length && s < y.length && x[s] === y[s]) s++;
  let e = 0;
  while (e < x.length - s && e < y.length - s && x[x.length - 1 - e] === y[y.length - 1 - e]) e++;
  const xs = x.slice(s, x.length - e), ys = y.slice(s, y.length - e), N = xs.length, M = ys.length;
  const all = (): ("c" | "d" | "a")[] => [...new Array<"d">(N).fill("d"), ...new Array<"a">(M).fill("a")];
  let mid: ("c" | "d" | "a")[] = [];
  if (N === 0 || M === 0) mid = all();
  else {
    // The greedy forward pass; each round's frontier is kept (its diagonals -d-1..d+1) to walk back from the end.
    const max = N + M, off = max + 1, v = new Int32Array(2 * max + 3), trace: Int32Array[] = [];
    let found = -1;
    for (let d = 0; d <= Math.min(max, limit) && found < 0; d++) {
      trace.push(v.slice(off - d - 1, off + d + 2));
      for (let k = -d; k <= d; k += 2) {
        let i = k === -d || (k !== d && v[off + k - 1]! < v[off + k + 1]!) ? v[off + k + 1]! : v[off + k - 1]! + 1;
        let j = i - k;
        while (i < N && j < M && xs[i] === ys[j]) { i++; j++; }
        v[off + k] = i;
        if (i >= N && j >= M) { found = d; break; }
      }
    }
    if (found < 0) mid = all();
    else {
      let i = N, j = M;
      for (let d = found; d > 0; d--) {
        const t = trace[d]!, at = (k: number): number => t[k + d + 1]!;
        const k = i - j, down = k === -d || (k !== d && at(k - 1) < at(k + 1));
        const pk = down ? k + 1 : k - 1, pi = at(pk), pj = pi - pk;
        while (i > pi && j > pj) { mid.push("c"); i--; j--; }
        if (down) { mid.push("a"); j--; } else { mid.push("d"); i--; }
      }
      while (i > 0 && j > 0) { mid.push("c"); i--; j--; }
      mid.reverse();
    }
  }
  const out: DiffLine[] = [];
  let a = 0, b = 0;
  for (let i = 0; i < s; i++) out.push({ k: "c", text: x[i]!, a: ++a, b: ++b });
  let xi = 0, yi = 0;
  for (let i = 0; i < mid.length;) {
    if (mid[i] === "c") { out.push({ k: "c", text: xs[xi++]!, a: ++a, b: ++b }); yi++; i++; continue; }
    // A run of changes: its removed lines, then its added ones.
    const added: DiffLine[] = [];
    for (; i < mid.length && mid[i] !== "c"; i++) {
      if (mid[i] === "d") out.push({ k: "d", text: xs[xi++]!, a: ++a, b: 0 });
      else added.push({ k: "a", text: ys[yi++]!, a: 0, b: ++b });
    }
    out.push(...added);
  }
  for (let i = x.length - e; i < x.length; i++) out.push({ k: "c", text: x[i]!, a: ++a, b: ++b });
  return out;
}

/** A diff as the review shows it: hunks of changed lines with `context` unchanged lines around each, and gaps for the
 * unchanged runs between them, each gap known by the index of its first line. A gap in `expanded` is shown as lines
 * (and joins the hunks beside it). A hunk says the lines it covers on each side, as `@@ -a,al +b,bl @@` does, and the
 * nearest declaration above it as written. No change: one gap. */
export function diffParts(lines: readonly DiffLine[], context: number, expanded: ReadonlySet<number>): ({ kind: "hunk"; lines: DiffLine[]; a: number; al: number; b: number; bl: number; title: string } | { kind: "gap"; id: number; count: number })[] {
  const n = lines.length, keep = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (lines[i]!.k !== "c") for (let d = Math.max(0, i - context); d <= Math.min(n - 1, i + context); d++) keep[d] = 1;
  for (let i = 0; i < n;) {
    if (keep[i]) { i++; continue; }
    let j = i;
    while (j < n && !keep[j]) j++;
    if (expanded.has(i)) for (let t = i; t < j; t++) keep[t] = 2;
    i = j;
  }
  // A declaration at the top of the module, a function or class within one, or a method.
  const top = /^(?:export\s+)?(?:default\s+)?(?:declare\s+)?(?:abstract\s+)?(?:async\s+)?(?:function\b|class\s|interface\s|enum\s|namespace\s|type\s+[\w$]+|(?:const|let|var)\s+[\w$]+\s*=)/;
  const nested = /^\s+(?:export\s+)?(?:async\s+)?(?:function\b|class\s)/;
  const method = /^\s+(?:(?:public|private|protected|static|readonly|async|get|set|override)\s+)*([\w$#]+)\s*\(.*\)\s*(?::[^{]*)?\{\s*$/;
  const title = (at: number): string => {
    for (let i = at - 1; i >= 0 && i >= at - 400; i--) {
      const l = lines[i]!;
      if (l.k === "a") continue;
      const m = method.exec(l.text);
      if (top.test(l.text) || nested.test(l.text) || (m && !/^(?:if|for|while|switch|catch|with|return|function)$/.test(m[1]!))) return l.text.trim().slice(0, 96);
    }
    return "";
  };
  const parts: ({ kind: "hunk"; lines: DiffLine[]; a: number; al: number; b: number; bl: number; title: string } | { kind: "gap"; id: number; count: number })[] = [];
  for (let i = 0; i < n;) {
    let j = i;
    if (keep[i]) {
      while (j < n && keep[j]) j++;
      const hunk = lines.slice(i, j);
      let a = 0, b = 0, al = 0, bl = 0;
      for (const l of hunk) {
        if (l.a) { if (!a) a = l.a; al++; }
        if (l.b) { if (!b) b = l.b; bl++; }
      }
      // A side with no line here starts after the line before it.
      if (!a) { for (let t = i - 1; t >= 0; t--) if (lines[t]!.a) { a = lines[t]!.a; break; } }
      if (!b) { for (let t = i - 1; t >= 0; t--) if (lines[t]!.b) { b = lines[t]!.b; break; } }
      parts.push({ kind: "hunk", lines: hunk, a, al, b, bl, title: title(i) });
    } else {
      while (j < n && !keep[j]) j++;
      parts.push({ kind: "gap", id: i, count: j - i });
    }
    i = j;
  }
  return parts;
}

/** Diff lines side by side: a kept line on both sides; in a run of changes, its removed lines beside its added ones,
 * in order, the shorter side padded with null. */
export function splitRows(lines: readonly DiffLine[]): { l: DiffLine | null; r: DiffLine | null }[] {
  const rows: { l: DiffLine | null; r: DiffLine | null }[] = [];
  for (let i = 0; i < lines.length;) {
    if (lines[i]!.k === "c") { rows.push({ l: lines[i]!, r: lines[i]! }); i++; continue; }
    const d: DiffLine[] = [], a: DiffLine[] = [];
    for (; i < lines.length && lines[i]!.k !== "c"; i++) (lines[i]!.k === "d" ? d : a).push(lines[i]!);
    for (let t = 0; t < Math.max(d.length, a.length); t++) rows.push({ l: d[t] ?? null, r: a[t] ?? null });
  }
  return rows;
}

/** What a changed line keeps of the line it replaces: the length of their common start and of their common end (which
 * do not overlap). The rest of each is what changed. */
export function inlineSpan(before: string, after: string): [number, number] {
  const max = Math.min(before.length, after.length);
  let p = 0;
  while (p < max && before[p] === after[p]) p++;
  let s = 0;
  while (s < max - p && before[before.length - 1 - s] === after[after.length - 1 - s]) s++;
  return [p, s];
}

/** One file of a dry run (profile/ui-server.ts's check). */
export interface CheckRow { file: string; functions: number; untyped: number; dynamic: number; refused: number }
type CheckCounts = { untyped: number; dynamic: number; refused: number; functions: number };

/** Two dry runs of a program compared: the counts in all, in the part `inside` says (null: no part), and each file whose
 * counts changed, the one that lost the most dynamic sites first. */
export function checkDelta(before: readonly CheckRow[], after: readonly CheckRow[], inside: ((file: string) => boolean) | null): {
  program: { before: CheckCounts; after: CheckCounts }; part: { before: CheckCounts; after: CheckCounts } | null;
  files: { file: string; before: CheckRow | null; after: CheckRow | null }[];
} {
  const keys = ["untyped", "dynamic", "refused", "functions"] as const;
  const zero = (): CheckCounts => ({ untyped: 0, dynamic: 0, refused: 0, functions: 0 });
  const was = new Map(before.map((f): [string, CheckRow] => [f.file, f])), now = new Map(after.map((f): [string, CheckRow] => [f.file, f]));
  const program = { before: zero(), after: zero() }, part = { before: zero(), after: zero() };
  const files: { file: string; before: CheckRow | null; after: CheckRow | null }[] = [];
  for (const file of new Set([...was.keys(), ...now.keys()])) {
    const b = was.get(file) ?? null, a = now.get(file) ?? null, within = inside !== null && inside(file);
    for (const k of keys) {
      program.before[k] += b?.[k] ?? 0; program.after[k] += a?.[k] ?? 0;
      if (within) { part.before[k] += b?.[k] ?? 0; part.after[k] += a?.[k] ?? 0; }
    }
    if (keys.some((k) => (b?.[k] ?? 0) !== (a?.[k] ?? 0))) files.push({ file, before: b, after: a });
  }
  const lost = (f: { before: CheckRow | null; after: CheckRow | null }): number => (f.before?.dynamic ?? 0) - (f.after?.dynamic ?? 0);
  files.sort((x, y) => lost(y) - lost(x) || (x.file < y.file ? -1 : x.file > y.file ? 1 : 0));
  return { program, part: inside ? part : null, files };
}
