// The project-gen app's pure parts (profile/ui-model.ts): the scope tree's rows, checks and keys, the review's diff and
// hunks, the overlay check's comparison. The page runs these functions' own source, so the last test runs them that way.
import { expect, test } from "vitest";
import { scopeTree } from "./scope.js";
import { checkDelta, checkedUnder, diffParts, inlineSpan, lineDiff, splitRows, treeKey, treeRows, type DiffLine } from "./ui-model.js";

const row = (file: string, dynamic: number, untyped = 0) => ({ file, functions: 4, untyped, dynamic, refused: 0 });
const TREE = scopeTree([row("app/main.ts", 2), row("app/views/list.ts", 9, 1), row("app/views/form.ts", 1), row("app/util.ts", 5, 2), row("tools/gen.ts", 0)]);

test("rows: open folders show their rows, folders first by name; a closed folder hides them", () => {
  const rows = treeRows(TREE, { open: new Set(["app/", "app/views/"]), sort: "name", desc: false });
  expect(rows.map((r) => [r.path, r.depth, r.parent])).toEqual([
    ["app/", 0, -1], ["app/views/", 1, 0], ["app/views/form.ts", 2, 1], ["app/views/list.ts", 2, 1], ["app/main.ts", 1, 0], ["app/util.ts", 1, 0], ["tools/", 0, -1],
  ]);
  expect(rows.map((r) => `${r.pos}/${r.size}`)).toEqual(["1/2", "1/3", "1/2", "2/2", "2/3", "3/3", "2/2"]);
  // Each row's share of its folder's dynamic sites.
  expect(rows.find((r) => r.path === "app/views/list.ts")!.share).toBe(0.9);
  expect(rows[0]!.share).toBe(1);
  expect(treeRows(TREE, { open: new Set(), sort: "name", desc: false }).map((r) => r.path)).toEqual(["app/", "tools/"]);
});

test("rows: sorted by a count, folders and files mix, larger first; a filter leaves out folders with nothing shown", () => {
  const byDynamic = treeRows(TREE, { open: new Set(["app/", "app/views/"]), sort: "dynamic", desc: true });
  expect(byDynamic.filter((r) => r.depth === 1).map((r) => r.name)).toEqual(["views", "util.ts", "main.ts"]);
  expect(treeRows(TREE, { open: new Set(["app/"]), sort: "name", desc: true }).filter((r) => r.depth === 1).map((r) => r.name)).toEqual(["views", "util.ts", "main.ts"]);
  const untyped = treeRows(TREE, { open: new Set(), invert: true, sort: "name", desc: false, keep: (f) => Number(f["untyped"]) > 0 });
  expect(untyped.map((r) => r.path)).toEqual(["app/", "app/views/", "app/views/list.ts", "app/util.ts"]);
  // While searching, every folder is open unless closed.
  expect(treeRows(TREE, { open: new Set(["app/views/"]), invert: true, sort: "name", desc: false, keep: (f) => Number(f["untyped"]) > 0 }).map((r) => r.path)).toEqual(["app/", "app/views/", "app/util.ts"]);
});

test("checks: each folder counts its checked files, so its box is all, none or mixed", () => {
  const on = checkedUnder(TREE, new Set(["app/views/list.ts", "app/views/form.ts", "app/main.ts"]));
  expect(on.get("app/views/")).toBe(2);
  expect(on.get("app/")).toBe(3);
  expect(on.get("tools/")).toBe(0);
  expect(on.get("")).toBe(3);
});

test("keys: arrows move, Right opens then enters, Left closes then goes up, Space and Enter", () => {
  const rows = treeRows(TREE, { open: new Set(["app/"]), sort: "name", desc: false });
  // app/, app/views/ (closed), app/main.ts, app/util.ts, tools/
  expect(treeKey("ArrowDown", rows, 0, 10)).toEqual({ kind: "move", at: 1 });
  expect(treeKey("ArrowUp", rows, 0, 10)).toEqual({ kind: "move", at: 0 });
  expect(treeKey("End", rows, 0, 10)).toEqual({ kind: "move", at: 4 });
  expect(treeKey("PageDown", rows, 1, 10)).toEqual({ kind: "move", at: 4 });
  expect(treeKey("ArrowRight", rows, 1, 10)).toEqual({ kind: "expand", at: 1 });
  expect(treeKey("ArrowRight", rows, 0, 10)).toEqual({ kind: "move", at: 1 });
  expect(treeKey("ArrowRight", rows, 2, 10)).toBeNull();
  expect(treeKey("ArrowLeft", rows, 0, 10)).toEqual({ kind: "collapse", at: 0 });
  expect(treeKey("ArrowLeft", rows, 3, 10)).toEqual({ kind: "move", at: 0 });
  expect(treeKey("ArrowLeft", rows, 4, 10)).toBeNull();
  expect(treeKey(" ", rows, 2, 10)).toEqual({ kind: "toggle", at: 2 });
  expect(treeKey("Enter", rows, 1, 10)).toEqual({ kind: "expand", at: 1 });
  expect(treeKey("Enter", rows, 2, 10)).toEqual({ kind: "toggle", at: 2 });
  expect(treeKey("ArrowDown", rows, -1, 10)).toEqual({ kind: "move", at: 0 });
  expect(treeKey("x", rows, 0, 10)).toBeNull();
  expect(treeKey("ArrowDown", [], 0, 10)).toBeNull();
});

/** The text of one side of a diff. */
const side = (lines: DiffLine[], k: "a" | "b"): string => lines.filter((l) => l.k === "c" || l.k === (k === "a" ? "d" : "a")).map((l) => l.text).join("\n");

test("diff: both texts come back from it, with each side's line numbers, changes as removed then added", () => {
  const before = "export function sum(a, b) {\n  return a + b;\n}\n\nconst x = 1;\nconst y = 2;\nlog(x, y);\n";
  const after = "export function sum(a: number, b: number): number {\n  return a + b;\n}\n\nconst x = 1;\nconst z = 3;\nconst y = 2;\nlog(x, y);\n";
  const d = lineDiff(before, after);
  expect(side(d, "a")).toBe(before.trimEnd());
  expect(side(d, "b")).toBe(after.trimEnd());
  expect(d.filter((l) => l.k !== "c").map((l) => [l.k, l.a, l.b])).toEqual([["d", 1, 0], ["a", 0, 1], ["a", 0, 6]]);
  expect(d.at(-1)).toEqual({ k: "c", text: "log(x, y);", a: 7, b: 8 });
  // Larger texts, many scattered changes: still exact, and no more lines than both texts hold.
  const big = Array.from({ length: 3000 }, (_, i) => `line ${i}`);
  const edited = big.map((l, i) => (i % 97 === 0 ? `${l}: number` : l)).filter((_, i) => i % 211 !== 5);
  const bd = lineDiff(big.join("\n"), edited.join("\n"));
  expect(side(bd, "a")).toBe(big.join("\n"));
  expect(side(bd, "b")).toBe(edited.join("\n"));
  expect(bd.filter((l) => l.k !== "c").length).toBe(2 * 31 + 15);
  // Past the limit: the middle as removed, then added.
  expect(lineDiff("a\nb\nc", "x\ny\nz", 1).map((l) => l.k)).toEqual(["d", "d", "d", "a", "a", "a"]);
  expect(lineDiff("same\n", "same\n")).toEqual([{ k: "c", text: "same", a: 1, b: 1 }]);
});

test("hunks: context around each change, unchanged runs between as gaps, a gap opened joins its hunks", () => {
  const before = Array.from({ length: 40 }, (_, i) => `l${i + 1}`);
  const after = before.map((l, i) => (i === 9 || i === 29 ? `${l} changed` : l));
  const d = lineDiff(before.join("\n"), after.join("\n"));
  const parts = diffParts(d, 3, new Set());
  expect(parts.map((p) => (p.kind === "gap" ? `gap ${p.count}` : `@@ -${p.a},${p.al} +${p.b},${p.bl}`))).toEqual(["gap 6", "@@ -7,7 +7,7", "gap 13", "@@ -27,7 +27,7", "gap 7"]);
  const gap = parts[2] as { id: number };
  const opened = diffParts(d, 3, new Set([gap.id]));
  expect(opened.map((p) => (p.kind === "gap" ? `gap ${p.count}` : `@@ -${p.a},${p.al} +${p.b},${p.bl}`))).toEqual(["gap 6", "@@ -7,27 +7,27", "gap 7"]);
  // The nearest declaration above a hunk names it.
  const code = "class Shelf {\n  count = 0;\n  add(item) {\n    this.count++;\n    return item;\n  }\n}\n";
  const hunk = diffParts(lineDiff(code, code.replace("add(item)", "add(item: Item)")), 0, new Set()).find((p) => p.kind === "hunk") as { title: string };
  expect(hunk.title).toBe("class Shelf {");
  expect(diffParts(lineDiff("a\nb", "a\nb"), 3, new Set())).toEqual([{ kind: "gap", id: 0, count: 2 }]);
});

test("side by side: removed beside added in order; what changed within a line", () => {
  const rows = splitRows(lineDiff("keep\nold one\nold two\nend", "keep\nnew one\nend"));
  expect(rows.map((r) => [r.l?.text ?? null, r.r?.text ?? null])).toEqual([["keep", "keep"], ["old one", "new one"], ["old two", null], ["end", "end"]]);
  expect(inlineSpan("function f(a, b) {", "function f(a: number, b) {")).toEqual([12, 6]);
  expect(inlineSpan("abc", "abc")).toEqual([3, 0]);
  expect(inlineSpan("aXa", "aa")).toEqual([1, 1]);
});

test("the overlay check against the check before the run: in all, in the part, the files that changed", () => {
  const before = [row("app/a.ts", 5, 2), row("app/b.ts", 3, 1), row("lib/c.ts", 4)];
  const after = [row("app/a.ts", 1, 0), row("app/b.ts", 3, 1), row("lib/c.ts", 2)];
  const d = checkDelta(before, after, (f) => f.startsWith("app/"));
  expect(d.program.before).toMatchObject({ dynamic: 12, untyped: 3 });
  expect(d.program.after).toMatchObject({ dynamic: 6, untyped: 1 });
  expect(d.part).toEqual({ before: { untyped: 3, dynamic: 8, refused: 0, functions: 8 }, after: { untyped: 1, dynamic: 4, refused: 0, functions: 8 } });
  expect(d.files.map((f) => f.file)).toEqual(["app/a.ts", "lib/c.ts"]);
  expect(checkDelta(before, after, null).part).toBeNull();
});

test("each function runs from its own source, as the page runs it", () => {
  const own = new Function(`${treeRows}\n${checkedUnder}\n${treeKey}\n${lineDiff}\n${diffParts}\n${splitRows}\n${inlineSpan}\n${checkDelta}\n` +
    "return { treeRows, checkedUnder, treeKey, lineDiff, diffParts, splitRows, inlineSpan, checkDelta };")() as Record<string, (...a: unknown[]) => unknown>;
  const rows = own["treeRows"]!(TREE, { open: new Set(["app/"]), sort: "dynamic", desc: true }) as { path: string }[];
  expect(rows.map((r) => r.path)).toEqual(treeRows(TREE, { open: new Set(["app/"]), sort: "dynamic", desc: true }).map((r) => r.path));
  expect(own["lineDiff"]!("a\nb\nc", "a\nB\nc")).toEqual(lineDiff("a\nb\nc", "a\nB\nc"));
  expect(own["diffParts"]!(lineDiff("a\nb\nc", "a\nB\nc"), 1, new Set())).toEqual(diffParts(lineDiff("a\nb\nc", "a\nB\nc"), 1, new Set()));
  expect((own["checkedUnder"]!(TREE, new Set(["tools/gen.ts"])) as Map<string, number>).get("tools/")).toBe(1);
});
