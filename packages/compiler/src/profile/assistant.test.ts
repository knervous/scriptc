import { describe, expect, it } from "vitest";
import { filesThatLowered, lowersProgram, programSite } from "./assistant.js";

describe("the assistant's measure", () => {
  it("counts a site with a place in the source as the program's, and one without as generated", () => {
    expect(programSite({ file: "/p/main.ts", start: 120, end: 131 })).toBe(true);
    expect(programSite({ file: "/p/main.ts", start: 0, end: 4 })).toBe(true);
    // The dispatchers the compiler generates carry the entry with no span.
    expect(programSite({ file: "/p/main.ts", start: 0, end: 0 })).toBe(false);
    expect(programSite({ start: 5, end: 9 })).toBe(false);
    expect(programSite(undefined)).toBe(false);
  });

  it("applies edits only when they lower the program's dynamic sites and add no refusal", () => {
    const before = { ok: true, refusals: 1, dynamicSites: 100 };
    expect(lowersProgram(before, { ok: true, refusals: 1, dynamicSites: 99 })).toBe(true);
    expect(lowersProgram(before, { ok: true, refusals: 1, dynamicSites: 100 })).toBe(false);
    expect(lowersProgram(before, { ok: true, refusals: 1, dynamicSites: 140 })).toBe(false);
    expect(lowersProgram(before, { ok: true, refusals: 2, dynamicSites: 50 })).toBe(false);
    expect(lowersProgram(before, { ok: false, refusals: 0, dynamicSites: 10 })).toBe(false);
  });

  it("names the changed files whose own sites went down, a copy counted where its typed text was measured", () => {
    const at = (file: string, n: number) => Array.from({ length: n }, () => ({ file }));
    const before = [...at("/p/a.js", 10), ...at("/p/b.js", 5), ...at("/p/c.js", 3)];
    const after = [...at("/p/a.mts", 4), ...at("/p/b.js", 9), ...at("/p/c.js", 3)];
    const counted = (f: string) => (f === "/p/a.js" ? "/p/a.mts" : f);
    expect(filesThatLowered(["/p/a.js", "/p/b.js", "/p/c.js"], before, after, counted)).toEqual(["/p/a.js"]);
  });
});
