import { expect, test } from "vitest";
import { refusalReport } from "./refusals.js";
import { renderRefusalReport } from "./report-html.js";

test("refusals grouped by shape, with the ones that only repeat another told apart", () => {
  const at = (code: string, start: number, message: string) => ({ code, message, loc: { file: "/p/a.ts", start, end: start + 1 } }) as never;
  const r = refusalReport([
    at("SC1090", 10, "method calls like 'a.b' is not supported yet (instantiating 'f' with <number>)"),
    at("SC1090", 10, "method calls like 'a.b' is not supported yet (instantiating 'f' with <string>)"),
    at("SC1090", 20, "method calls like 'c.d' is not supported yet"),
    at("SC2004", 20, "uses of 'x' inherit the blocker on its declaration"),
    at("SC2004", 30, "uses of 'x' inherit the blocker on its declaration"),
  ], (_file, offset) => offset, (file) => file.slice(3));
  expect(r).toMatchObject({ refusals: 5, places: 3, roots: 2, files: ["a.ts"] });
  expect(r.groups.map((g) => [g.code, g.refusals, g.places, g.followOn])).toEqual([["SC1090", 3, 2, false], ["SC2004", 2, 2, true]]);
  // The page of a run that stops there: the roots first, then what follows from them.
  const page = renderRefusalReport(r, "a.ts", "out", "now", "Type '<A>' is missing");
  expect(page).toContain("<b>2</b><span>places to fix first</span>");
  expect(page).toContain("Type '&lt;A&gt;' is missing");
  expect(page.indexOf("method calls like")).toBeLessThan(page.indexOf("uses of"));
});
