import { expect, test } from "vitest";
import { sourceTextPaths } from "./source-paths.js";

test("a project's files show from its root, others without the folders above their package", () => {
  const text = sourceTextPaths("/home/me/app", (folder) => folder === "/home/me/shared/kit");
  expect(text("/home/me/app/src/main.ts")).toBe("src/main.ts");
  expect(text("/home/me/app/node_modules/pkg/index.js")).toBe("node_modules/pkg/index.js");
  expect(text("/home/me/other/node_modules/pkg/index.js")).toMatch(/^external-[0-9a-f]{8}\/node_modules\/pkg\/index\.js$/);
  expect(text("/home/me/shared/kit/src/a.ts")).toMatch(/^external-[0-9a-f]{8}\/kit\/src\/a\.ts$/);
  expect(text("/tmp/x/loose.ts")).toMatch(/^external-[0-9a-f]{8}\/loose\.ts$/);
  // Two folders with the same names inside stay two, and text that is no absolute path stays as it is.
  expect(text("/home/me/third/node_modules/pkg/index.js")).not.toBe(text("/home/me/other/node_modules/pkg/index.js"));
  expect(text("src/main.ts")).toBe("src/main.ts");
  // A folder whose name starts like the root's is another folder.
  expect(text("/home/me/app2/a.ts")).toMatch(/^external-/);
});

test("a Windows root matches either slash and any case of the drive", () => {
  const text = sourceTextPaths("C:\\work\\app", () => false);
  expect(text("c:\\work\\app\\src\\main.ts")).toBe("src/main.ts");
  expect(text("D:\\lib\\a.ts")).toMatch(/^external-[0-9a-f]{8}\/a\.ts$/);
});
