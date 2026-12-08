import { expect, test } from "vitest";
import { alignFunctionEntries } from "./function-alignment.js";

test("only functions with a loop pad to a cache line", () => {
  const straight = `define void @a(ptr %p) #0 {\nentry:\n  br i1 true, label %"x y", label %end\n"x y":\n  br label %end\nend:\n  ret void\n}`;
  const loop = `define void @b() #0 {\nentry:\n  br label %again\nagain:\n  br i1 true, label %again, label %end\nend:\n  ret void\n}`;
  const lines = ["define i32 @lines() #0 {", "entry:", "  br label %end", "end:", "  ret i32 0", "}"];
  const named = `define void @c() align 4 #0 {\nentry:\n  ret void\n}`;
  const unnamed = `define void @d() unnamed_addr #0 {\nentry:\n  ret void\n}`;
  const out = alignFunctionEntries([`${straight}\n${loop}`, named, unnamed, ...lines, "define i32 @main() #0 {", "entry:", "  br label %entry2", "entry2:\n  br label %entry2", "}"]).join("\n");
  expect(out.match(/^define .*$/gm)).toEqual([
    "define void @a(ptr %p) align 16 #0 {",
    "define void @b() align 64 #0 {",
    "define void @c() align 4 #0 {",
    "define void @d() unnamed_addr align 16 #0 {",
    "define i32 @lines() align 16 #0 {",
    "define i32 @main() align 64 #0 {",
  ]);
});
