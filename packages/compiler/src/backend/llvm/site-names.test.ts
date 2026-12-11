import { expect, test } from "vitest";
import { stableSiteNames } from "./site-names.js";

/** A module whose functions each use the property caches listed for them, numbered in order as the emitter numbers them. */
function module(functions: readonly (readonly [string, number])[]): string[] {
  let next = 0;
  const definitions: string[] = [];
  const bodies: string[] = [];
  for (const [name, sites] of functions) {
    const lines = [`define internal void @${name}(ptr %o) align 16 #0 {`, "entry:"];
    for (let site = 0; site < sites; site++) {
      definitions.push(`@sc_js_ic_${next} = internal global [21 x i64] zeroinitializer`);
      lines.push(`  %c${site} = call zeroext i1 @scr_js_store_probe(ptr %o, ptr @sc_lit_1, ptr %o, ptr @sc_js_ic_${next++})`);
    }
    lines.push("  ret void", "}");
    bodies.push(lines.join("\n"));
  }
  return [definitions.join("\n"), ...bodies];
}

/** The text of function `name`. */
function body(parts: readonly string[], name: string): string {
  return parts.find((part) => part.includes(`@${name}(`))!;
}

test("a site more in one function leaves every other function's text as it was", () => {
  const before = stableSiteNames(module([["sc_f_a", 2], ["sc_f_b", 1], ["sc_f_c", 3]]));
  // `a` gains a property store: the counter numbers every later site one higher.
  const after = stableSiteNames(module([["sc_f_a", 3], ["sc_f_b", 1], ["sc_f_c", 3]]));
  expect(body(after, "sc_f_b")).toBe(body(before, "sc_f_b"));
  expect(body(after, "sc_f_c")).toBe(body(before, "sc_f_c"));
  expect(body(after, "sc_f_a")).not.toBe(body(before, "sc_f_a"));
  // Without the renaming the numbers move: `c`'s first site was 3 and is now 4.
  const numbered = module([["sc_f_a", 3], ["sc_f_b", 1], ["sc_f_c", 3]]);
  expect(body(numbered, "sc_f_c")).not.toBe(body(module([["sc_f_a", 2], ["sc_f_b", 1], ["sc_f_c", 3]]), "sc_f_c"));
});

test("every reference and the definition take one name, unique across functions", () => {
  const parts = stableSiteNames(module([["sc_f_a", 2], ["sc_f_b", 2]]));
  const text = parts.join("\n");
  const defined = [...text.matchAll(/^@(sc_js_ic_\w+) = internal global/gm)].map((match) => match[1]);
  const used = [...text.matchAll(/ptr @(sc_js_ic_\w+)\)/g)].map((match) => match[1]);
  expect(new Set(defined).size).toBe(4);
  expect(new Set(used)).toEqual(new Set(defined));
  expect(text).not.toMatch(/@sc_js_ic_\d+\b(?!_)/);
});

test("a copy of a body keeps the first function's names, and an unnamed site keeps its number", () => {
  const parts = [
    "@sc_js_ic_0 = internal global [21 x i64] zeroinitializer\n@sc_js_ic_1 = internal global [21 x i64] zeroinitializer",
    "define internal void @sc_f_a(ptr %o) {\nentry:\n  call void @use(ptr @sc_js_ic_0)\n  ret void\n}",
    "define internal void @sc_f_a.copy(ptr %o) {\nentry:\n  call void @use(ptr @sc_js_ic_0)\n  ret void\n}",
  ];
  const renamed = stableSiteNames(parts);
  const name = /@(sc_js_ic_[0-9a-f]{16}_0)\)/.exec(renamed[1]!)![1];
  expect(renamed[2]).toContain(`@${name})`);
  expect(renamed[0]).toContain(`@${name} = internal`);
  expect(renamed[0]).toContain("@sc_js_ic_1 = internal");
});

test("each family of numbered sites is named the same way", () => {
  const parts = stableSiteNames([
    "@sc_dyn_read_ic_0 = internal global { ptr, i64, i64, ptr } zeroinitializer\n@sc_spec_bails_0 = internal global i8 0\n@sc_js_group_0 = internal global [4 x i64] zeroinitializer",
    "define internal void @sc_f_a() {\nentry:\n  call void @use(ptr @sc_dyn_read_ic_0, ptr @sc_spec_bails_0, ptr @sc_js_group_0)\n  ret void\n}",
  ]);
  expect(parts[1]).toMatch(/@sc_dyn_read_ic_[0-9a-f]{16}_0, ptr @sc_spec_bails_[0-9a-f]{16}_0, ptr @sc_js_group_[0-9a-f]{16}_0\)/);
});
