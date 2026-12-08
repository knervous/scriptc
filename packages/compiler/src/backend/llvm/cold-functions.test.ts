import { describe, expect, it } from "vitest";
import { coldHelpers, compileForSize } from "./cold-functions.js";

const fn = (attrs: string): string => [
  `define internal ptr @f(ptr %p0) ${attrs}#0 !dbg !7 { ; f`,
  `  %a = call ptr @sc_rc_retain_dyn(ptr %p0)`,
  `  call void @sc_rc_release_str(ptr %b)`,
  `  call void @sc_rc_release_record(ptr %c)`,
  `  ret ptr %a`,
  `}`,
].join("\n");

describe("compileForSize", () => {
  it("marks the function and calls the counting helpers", () => {
    const used = new Set<string>(), out = compileForSize(fn("align 64 "), used);
    expect(out).toContain("define internal ptr @f(ptr %p0) align 64 minsize optsize #0 !dbg !7 { ; f");
    expect(out).toContain("%a = call preserve_mostcc ptr @sc_cold_retain_dyn(ptr %p0)");
    expect(out).toContain("call preserve_mostcc void @sc_cold_release_str(ptr %b)");
    expect(out).toContain("call void @sc_rc_release_record(ptr %c)");
    expect([...used].sort()).toEqual(["release str", "retain dyn"]);
    const helpers = coldHelpers(used, "#0").join("\n");
    expect(helpers.match(/^define internal preserve_mostcc /gm)).toHaveLength(2);
    expect(helpers).toContain("call void @sc_rc_release_str(ptr %v)");
  });

  it("leaves a small closure out of line", () => {
    expect(compileForSize(fn("align 16 alwaysinline "), new Set())).toContain("@f(ptr %p0) align 16 minsize optsize #0");
    expect(compileForSize(fn("align 16 alwaysinline minsize optsize "), new Set())).toContain("@f(ptr %p0) align 16 minsize optsize #0");
  });

  it("leaves a function's attributes once", () => {
    expect(compileForSize(fn("minsize optsize "), new Set()).match(/minsize optsize/g)).toHaveLength(1);
  });
});
