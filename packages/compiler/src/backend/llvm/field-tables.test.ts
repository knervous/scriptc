// This file is part of this fork of scriptc (Apache-2.0); see MODIFICATIONS.md.
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { tableRef } from "./field-tables.js";

const missing = (tool: string): boolean => spawnSync(tool, ["--version"]).status !== 0;

test.skipIf(missing("clang") || missing("ld.lld"))("a table that names a runtime function links into an ELF shared library", () => {
  const dir = mkdtempSync(join(tmpdir(), "scriptw-field-tables-"));
  try {
    const host = { sizeType: "i64" } as const;
    writeFileSync(join(dir, "table.ll"), `declare void @scr_dyn_release(ptr)
define internal void @own(ptr %p) {
  ret void
}
@table = internal constant [2 x i32] [${tableRef(host, "table", "@scr_dyn_release")}, ${tableRef(host, "table", "@own")}], align 4
define i32 @get(i64 %i) {
  %s = getelementptr i32, ptr @table, i64 %i
  %v = load i32, ptr %s
  ret i32 %v
}
`);
    writeFileSync(join(dir, "runtime.c"), "void scr_dyn_release(void *p) { (void)p; }\n");
    for (const target of ["x86_64-linux-gnu", "aarch64-linux-gnu"]) {
      for (const file of ["table.ll", "runtime.c"])
        expect(spawnSync("clang", ["-target", target, "-fPIC", "-Wno-override-module", "-c", file, "-o", `${file}.o`], { cwd: dir, encoding: "utf8" }).stderr).toBe("");
      expect(spawnSync("ld.lld", ["-shared", "-o", "lib.so", "table.ll.o", "runtime.c.o"], { cwd: dir, encoding: "utf8" })).toMatchObject({ status: 0, stderr: "" });
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
