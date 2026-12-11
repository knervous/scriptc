// This file is part of this fork of scriptc (Apache-2.0); see MODIFICATIONS.md.
import { expect, test } from "vitest";
import type { LlvmEmitterContext } from "./expr-context.js";
import { addressBlock, layOutBlock, ThreadBlock } from "./thread-block.js";

const host = { sizeType: "i64" } as LlvmEmitterContext;

const made = (name: string): string =>
  `  ${name}.at = call ptr @llvm.threadlocal.address.p0(ptr @sc_block)\n  ${name} = load ptr, ptr ${name}.at, !invariant.load !{}`;

function block(): ThreadBlock {
  const b = new ThreadBlock();
  b.variable("sc_g_often", "ptr");
  b.variable("sc_g_flag", "i1");
  b.variable("sc_g_once", "double");
  b.variable("sc_g_pair", "{ i32, double }");
  b.functionValues.set("sc_fc_f", { call: "@sc_w_f", lending: null, kind: 2 });
  b.classObjects.set("sc_co_C", { ctor: "@sc_ct_C", name: "@sc_s_C", baseName: null, pre: 3, post: 4, length: 1, ownStatics: true });
  b.releases.set("sc_g_unused", "@scr_dyn_release").set("sc_g_often", "@scr_dyn_release");
  return b;
}

test("a thread's variables become offsets in its block", () => {
  const b = block();
  const addressed = addressBlock([`define void @a(i1 %c) {
entry:
  %x = load double, ptr @sc_g_once
  %y = load ptr, ptr @sc_g_often
  store ptr %y, ptr @sc_g_often
  store ptr null, ptr @sc_g_pair ; @sc_g_often in a comment
  br i1 %c, label %t, label %j
t:
  %p = load ptr, ptr getelementptr inbounds (%ScrClosure, ptr @sc_fc_f, i64 0, i32 3)
  %f = load i1, ptr @sc_g_flag
  br label %j
j:
  %v = phi ptr [ @sc_fc_f, %t ], [ null, %entry ]
  call void @use(ptr @sc_js_ic_1, ptr @sc_co_C, ptr @sc_dyn_read_ic_0)
  ret void
}`], b)[0]!;
  // One address per basic block, and a phi's value made where the function starts.
  expect(addressed).toBe(`define void @a(i1 %c) {
entry:
${made("%tc.block0")}
  %tc.0 = getelementptr inbounds i8, ptr %tc.block0, i64 @slot.sc_g_once
${made("%tc.5.block")}
  %tc.5 = getelementptr inbounds i8, ptr %tc.5.block, i64 @slot.sc_fc_f
  %x = load double, ptr %tc.0
  %tc.1 = getelementptr inbounds i8, ptr %tc.block0, i64 @slot.sc_g_often
  %y = load ptr, ptr %tc.1
  store ptr %y, ptr %tc.1
  store ptr null, ptr @sc_g_pair ; @sc_g_often in a comment
  br i1 %c, label %t, label %j
t:
${made("%tc.block2")}
  %tc.2 = getelementptr inbounds i8, ptr %tc.block2, i64 @slot.sc_fc_f
  %tc.3 = getelementptr inbounds %ScrClosure, ptr %tc.2, i64 0, i32 3
  %p = load ptr, ptr %tc.3
  %tc.4 = getelementptr inbounds i8, ptr %tc.block2, i64 @slot.sc_g_flag
  %f = load i1, ptr %tc.4
  br label %j
j:
  %v = phi ptr [ %tc.5, %t ], [ null, %entry ]
${made("%tc.block6")}
  %tc.6 = getelementptr inbounds i8, ptr %tc.block6, i64 -336
  %tc.7 = getelementptr inbounds i8, ptr %tc.block6, i64 @slot.sc_co_C
  %tc.8 = getelementptr inbounds i8, ptr %tc.block6, i64 @slot.sc_dyn_read_ic_0
  call void @use(ptr %tc.6, ptr %tc.7, ptr %tc.8)
  ret void
}`);
  const [code, values, classes, releases, image] = layOutBlock(host, b, [addressed], 2);
  expect(code).not.toContain("@slot.");
  // The flag, the variable with more uses, the other, the read cache, the class object, the function value.
  expect([...code!.matchAll(/%tc\.\d+ = getelementptr inbounds i8, ptr [^,]+, i64 (-?\d+)/g)].map((m) => Number(m[1]))).toEqual([16, 144, 8, 144, 0, -336, 56, 24]);
  expect(values).toContain("ptrtoint (ptr @sc_w_f to i64)");
  expect(classes).toContain("i32 3, i32 4, i32 1, i32 1 }]");
  expect(releases).toContain("[1 x { i32, i32 }] [{ i32, i32 } { i32 8, ");
  expect(image).toContain("{ i64 336, i64 200, ");
});

test("a thread's variable in another constant is refused", () => {
  expect(() => addressBlock([`define void @a() {\n  %x = add i64 0, ptrtoint (ptr @sc_fc_f to i64)\n  ret void\n}`], block())).toThrow("in the constant");
});
