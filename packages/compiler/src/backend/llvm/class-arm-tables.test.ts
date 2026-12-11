// This file is part of this fork of scriptc (Apache-2.0); see MODIFICATIONS.md.
import { expect, test } from "vitest";
import { tableClassArms } from "./class-arm-tables.js";

/** `value.name(callback)` over `classes` classes, where class 3 does more than call its helper. */
function dispatch(symbol: string, classes: number, odd = 3): string {
  const all = Array.from({ length: classes }, (_, i) => i + 1);
  let t = 5;
  return [
    `define internal ptr @${symbol}(ptr %p0, ptr %p1) minsize optsize #0 { ; %dyn.class.call.${symbol}`,
    `entry:`,
    `  %a0 = alloca ptr`,
    `  %s2 = alloca i32`,
    `  %t0 = load ptr, ptr %a0`,
    `  %t1 = call i32 @sc_class_ref_exact(ptr %t0)`,
    `  store i32 0, ptr %s2`,
    `  switch i32 %t1, label %class.case.done0 [ ${all.map((i) => `i32 ${100 - i}, label %class.case.is${i}`).join(" ")} ]`,
    ...all.flatMap((i) => [`class.case.is${i}:`, `  store i32 ${i}, ptr %s2`, `  br label %class.case.done0`]),
    `class.case.done0:`,
    `  %t3 = load i32, ptr %s2`,
    `  switch i32 %t3, label %sw.e${classes + 1} [ ${all.map((i) => `i32 ${i}, label %sw.c${classes + 1 + i}`).join(" ")} ]`,
    ...all.flatMap((i) => [
      `sw.c${classes + 1 + i}:`,
      `  %t${++t} = load ptr, ptr %a0`,
      ...(i === odd ? [`  call void @scr_note(ptr %t${t})`] : []),
      `  %t${t + 1} = call ptr @helper_${symbol}_${i}(ptr %t${t}, ptr %p1) ; class ${i}`,
      `  ret ptr %t${++t}`]),
    `sw.e${classes + 1}:`,
    `  %t${t + 1} = call ptr @other(ptr %p0)`,
    `  ret ptr %t${t + 1}`,
    `}`,
    ``,
  ].join("\n");
}

test("plain arms become rows, sorted by class, and the others stay", () => {
  const tables: string[] = [];
  const out = tableClassArms(dispatch("a", 6), (rows) => { tables.push(rows.map((r) => `${r.number} ${r.callee}`).join()); return `@rows`; });
  expect(tables).toEqual(["94 helper_a_6,95 helper_a_5,96 helper_a_4,98 helper_a_2,99 helper_a_1"]);
  expect(out).toBe(`define internal ptr @a(ptr %p0, ptr %p1) minsize optsize #0 { ; %dyn.class.call.a
entry:
  %a0 = alloca ptr
  %t0 = alloca i32
  %t1 = load ptr, ptr %a0
  %t2 = call i32 @sc_class_ref_exact(ptr %t1)
  store i32 0, ptr %t0
  %ct0.f = call ptr @scr_class_row(ptr @rows, i32 %t2)
  %ct0.h = icmp ne ptr %ct0.f, null
  br i1 %ct0.h, label %b0, label %b1
b0:
  %t3 = load ptr, ptr %a0
  %t4 = call ptr %ct0.f(ptr %t3, ptr %p1)
  ret ptr %t4
b1:
  switch i32 %t2, label %b3 [ i32 97, label %b2 ]
b2:
  store i32 3, ptr %t0
  br label %b3
b3:
  %t5 = load i32, ptr %t0
  switch i32 %t5, label %b5 [ i32 3, label %b4 ]
b4:
  %t6 = load ptr, ptr %a0
  call void @scr_note(ptr %t6)
  %t7 = call ptr @helper_a_3(ptr %t6, ptr %p1) ; class 3
  ret ptr %t7
b5:
  %t8 = call ptr @other(ptr %p0)
  ret ptr %t8
}
`);
});

test("what is left reads the same however many classes there were", () => {
  const [few, many] = [dispatch("a", 5, 0), dispatch("a", 40, 0)].map((def) => tableClassArms(def, () => `@rows`));
  expect(few).toBe(many);
  expect(few).not.toContain("switch");
  const small = dispatch("a", 4, 2);
  expect(tableClassArms(small, () => `@rows`)).toBe(small);
});
