// project-gen's scope (profile/scope.ts): which paths a run works on, the fewest prefixes for a choice of files, and the
// report's tree of them; and the report page's picker, which runs those functions' own source.
import { expect, test } from "vitest";
import { renderAssistantReport, type AssistantReport } from "./report-html.js";
import { inScope, scopeTree, selectionPrefixes } from "./scope.js";

test("a path is in scope under an include prefix (any, when there is none) and under no exclude prefix", () => {
  expect(inScope("src/ui/panel.ts", undefined)).toBe(true);
  expect(inScope("src/ui/panel.ts", { include: [] })).toBe(true);
  expect(inScope("src/ui/panel.ts", { include: ["src/ui/"] })).toBe(true);
  expect(inScope("src/ui-kit/panel.ts", { include: ["src/ui/"] })).toBe(false);
  expect(inScope("src/ui/panel.ts", { include: ["src/"], exclude: ["src/ui/"] })).toBe(false);
  expect(inScope("src\\ui\\panel.ts", { include: ["src/ui/"] })).toBe(true);
});

const PATHS = ["lib/a/one.ts", "lib/a/two.ts", "lib/b/deep/three.ts", "lib/b/four.ts", "main.ts", "../shared/util.ts"];

test("the fewest prefixes: a folder all of whose files are chosen is one prefix, the rest are files; all chosen is none", () => {
  expect(selectionPrefixes(PATHS, PATHS)).toEqual([]);
  expect(selectionPrefixes(PATHS, ["lib/a/one.ts", "lib/a/two.ts"])).toEqual(["lib/a/"]);
  expect(selectionPrefixes(PATHS, ["lib/a/one.ts", "lib/a/two.ts", "lib/b/deep/three.ts", "lib/b/four.ts"])).toEqual(["lib/"]);
  expect(selectionPrefixes(PATHS, ["lib/a/one.ts", "lib/b/deep/three.ts", "main.ts"])).toEqual(["lib/a/one.ts", "lib/b/deep/", "main.ts"]);
  expect(selectionPrefixes(PATHS, ["../shared/util.ts"])).toEqual(["../"]);
  expect(selectionPrefixes(PATHS, [])).toEqual([]);
  // What the prefixes choose is what was chosen.
  const chosen = ["lib/b/four.ts", "lib/b/deep/three.ts", "../shared/util.ts"];
  const prefixes = selectionPrefixes(PATHS, chosen);
  expect(PATHS.filter((p) => inScope(p, { include: prefixes })).sort()).toEqual([...chosen].sort());
});

test("the tree reads as an explorer's: folders first by name, chains of single folders as one, totals summed", () => {
  const row = (file: string, dynamic: number, edits = 0) => ({ file, sites: dynamic * 2, dynamic, edits, fenced: 0 });
  const tree = scopeTree([row("main.ts", 1), row("lib/b/four.ts", 4, 1), row("lib/a/one.ts", 2), row("deep/er/still/x.ts", 3)]);
  expect(tree.folders.map((f) => [f.name, f.path])).toEqual([["deep/er/still", "deep/er/still/"], ["lib", "lib/"]]);
  expect(tree.files.map((f) => f.file)).toEqual(["main.ts"]);
  const lib = tree.folders[1]!;
  expect(lib.folders.map((f) => f.name)).toEqual(["a", "b"]);
  expect(lib.under).toEqual(["lib/a/one.ts", "lib/b/four.ts"]);
  expect(lib.totals).toEqual({ sites: 12, dynamic: 6, edits: 1, fenced: 0 });
  expect(tree.totals.dynamic).toBe(10);
});

/** A report of a run over `files` in `scope`. */
const report = (files: string[], scope?: AssistantReport["scope"]): AssistantReport => ({
  entry: "app/main.ts", out: ".scriptw/gen", when: "2026-12-15 12:00 UTC", level: "exact", apply: "overlay",
  exploration: { actions: 1, coverage: 1, startCoverage: 1, sites: 1, functions: 1, reached: 1, stopped: "saturated", browser: "1", ms: 1 },
  steps: [], ms: { record: 1, explore: 1, total: 1 }, profile: { sites: 1, typed: 1, polymorphic: [] },
  modules: files.map((file) => ({ file, pkg: null, state: "dynamic", sites: 3, dynamicSites: 2, fenced: [] })),
  edits: { kept: [{ file: files[0]!, line: 1, rule: "r", text: "t" }], dropped: [], assumptions: [] }, measure: null, ...(scope ? { scope } : {}),
  refusals: [], unreached: [], applied: { overlay: [], written: [], refused: [], stale: [] }, errors: [],
});

test("the report's picker: the files as data, this run's scope, and a script that parses on its own", () => {
  const html = renderAssistantReport(report(["lib/a/one.ts", "lib/</script>x.ts"], { include: ["lib/a/"], exclude: [], before: 2, after: 1, outsideBefore: 2, outsideAfter: 2 }));
  const data = JSON.parse(/<script type="application\/json" id="scope-data">([\s\S]*?)<\/script>/.exec(html)![1]!) as { files: { file: string; edits: number }[]; scope: unknown };
  expect(data.files.map((f) => [f.file, f.edits])).toEqual([["lib/a/one.ts", 1], ["lib/</script>x.ts", 0]]);
  expect(data.scope).toEqual({ include: ["lib/a/"], exclude: [] });
  // The picker's script: inScope, selectionPrefixes and scopeTree's own source, then the page half.
  const script = /<script>\n([\s\S]*?)<\/script>/.exec(html)![1]!;
  expect(() => new Function(script)).not.toThrow();
  expect(script).toContain("function selectionPrefixes(");
  expect(html).toContain("<a href=\"#scope\">Choose a part</a>");
  // A program with no files of its own has no picker.
  expect(renderAssistantReport({ ...report(["x.ts"]), modules: [] })).not.toContain("id=\"scope\"");
});
