import { describe, expect, it } from "vitest";
import { shareAlikeFunctions } from "./alike-functions.js";

/** A member read's form: one slot, one name (used twice) and one callee differ. */
const read = (symbol: string, struct: string, slot: number, name: string, callee = "scr_dyn_has_own"): string => [
  `define internal ptr @${symbol}(ptr %p0) align 16 #0 { ; ${symbol}`,
  `entry:`,
  `  %t0 = call zeroext i1 @${callee}(ptr %p0, ptr @${name})`,
  `  br i1 %t0, label %own, label %other`,
  `own:`,
  `  %t1 = getelementptr inbounds i8, ptr %p0, i64 16 ; ->v.typed_ref.ptr`,
  `  %t2 = load ptr, ptr %t1`,
  `  %t3 = getelementptr inbounds %${struct}, ptr %t2, i64 0, i32 ${slot}`,
  `  %t4 = load ptr, ptr %t3, !tbaa !${slot + 100}`,
  `  ret ptr %t4`,
  `other:`,
  `  %t5 = call ptr @scr_dyn_bag_get(ptr %p0, ptr @${name}, ptr null)`,
  `  %t6 = getelementptr inbounds i8, ptr %p0, i64 24`,
  `  store ptr null, ptr %t6`,
  `  ret ptr %t5`,
  `}`,
  ``,
].join("\n");

describe("shareAlikeFunctions", () => {
  it("keeps one body, with what differs as arguments", () => {
    const defs = [read("a", "sc_o_A", 1, "lit_x"), read("b", "sc_o_B", 4, "lit_y"), read("c", "sc_o_B", 5, "lit_x")];
    const shared = shareAlikeFunctions(defs, () => true).join("\n");
    expect(shared.match(/^define /gm)).toHaveLength(1);
    expect(shared).toMatch(/^define internal ptr @(\w+)\(ptr %p0, ptr %alike\.0, i64 %alike\.1\) noinline align 16 #0 \{/);
    expect(shared).toContain("call zeroext i1 @scr_dyn_has_own(ptr %p0, ptr %alike.0)");
    expect(shared).toContain("%t3 = getelementptr inbounds i8, ptr %t2, i64 %alike.1");
    expect(shared).toContain("call ptr @scr_dyn_bag_get(ptr %p0, ptr %alike.0, ptr null)");
    expect(shared).not.toContain("!tbaa");
    expect(defs[1]).toContain("define internal ptr @b(ptr %p0) align 4 #0 {");
    expect(defs[1]).toMatch(/tail call ptr @\w+\(ptr %p0, ptr @lit_y, i64 ptrtoint \(ptr getelementptr \(%sc_o_B, ptr null, i64 0, i32 4\) to i64\)\)/);
  });

  it("passes a callee that differs", () => {
    const defs = ["f", "g", "h"].map((callee, i) => read(`r${i}`, "sc_o_A", 1, "lit_x", callee));
    expect(shareAlikeFunctions(defs, () => true).join("\n")).toContain("call zeroext i1 %alike.0(ptr %p0, ptr @lit_x)");
  });

  it("leaves two alike, other forms, constants an instruction needs and functions not eligible", () => {
    const two = [read("a", "sc_o_A", 1, "x"), read("b", "sc_o_A", 2, "x"), read("c", "sc_o_A", 3, "x").replace("i64 24", "i64 24\n  fence seq_cst")];
    const local = ["x", "y", "z"].map((name) => read(name, "sc_o_A", 1, "x").replace("store ptr null, ptr %t6", `call ptr @llvm.threadlocal.address.p0(ptr @${name})`));
    for (const defs of [two, local, two.map((_, i) => read(`s${i}`, "sc_o_A", i, "x"))]) {
      const before = [...defs];
      expect(shareAlikeFunctions(defs, () => defs.length === 3 && before[0]!.includes("@s0") === false)).toEqual([]);
      expect(defs.map((d) => d.trimEnd())).toEqual(before.map((d) => d.trimEnd()));
    }
  });

  it("treats a function and its wrapper in one entry apart", () => {
    const wrapper = (name: string): string => `\ndefine internal ptr @w_${name}(ptr %p0) #0 {\nentry:\n  %r = call ptr @${name}(ptr %p0)\n  ret ptr %r\n}\n`;
    const defs = ["a", "b", "c"].map((name, i) => read(name, "sc_o_A", i, "x") + wrapper(name));
    expect(shareAlikeFunctions(defs, () => true).filter((l) => l.startsWith("define"))).toHaveLength(1);
    expect(defs[2]!.match(/^define /gm)).toHaveLength(2);
    expect(defs[2]).toContain("define internal ptr @w_c(ptr %p0) #0 {");
  });
});
