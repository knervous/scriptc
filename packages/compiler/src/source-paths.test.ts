import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { sourceSitePaths, sourceTextPaths } from "./source-paths.js";

// The page host reaches these modules (browser-target.ts imports source-paths.ts): a Node built-in import there stops a
// page's program before it starts (project-gen's explore saw "the page never started the program").
test("source-paths.ts and browser-target.ts import no Node built-in", () => {
  for (const file of ["source-paths.ts", "frontend/browser-target.ts"]) {
    expect({ file, imports: readFileSync(new URL(`./${file}`, import.meta.url), "utf8").match(/from "node:[^"]+"/g) ?? [] }).toEqual({ file, imports: [] });
  }
});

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

test("a folder outside the root is hashed by its path from the root: the same layout gives the same name anywhere", () => {
  const here = sourceTextPaths("/home/me/app", () => false), there = sourceTextPaths("/srv/build/app", () => false);
  expect(here("/home/me/vendor/node_modules/pkg/index.js")).toBe(sourceTextPaths("/srv/x", () => false, "/home/me/app")("/home/me/vendor/node_modules/pkg/index.js"));
  expect(here("/home/me/vendor/node_modules/pkg/index.js")).toBe(there("/srv/build/vendor/node_modules/pkg/index.js"));
  expect(here("/home/me/vendor/node_modules/pkg/index.js")).not.toBe(here("/home/me/other/node_modules/pkg/index.js"));
});

test("a Windows root matches either slash and any case of the drive", () => {
  const text = sourceTextPaths("C:\\work\\app", () => false);
  expect(text("c:\\work\\app\\src\\main.ts")).toBe("src/main.ts");
  expect(text("D:\\lib\\a.ts")).toMatch(/^external-[0-9a-f]{8}\/a\.ts$/);
});

// An app built with the default map (its repository as /app, the home folder as ~) and its repository as the text root:
// a library beside the repository, outside the home folder, is named by URL as its stack frames name it, under /app.
test("a source outside every mapped folder takes its text name under the root's mapped path", () => {
  const map = [["/build/work/app", "/app"], ["/home/me", "~"]] as const;
  const site = sourceSitePaths(map, "/build/work/app", (folder) => folder === "/build/work/lib");
  expect(site("/build/work/app/src/main.ts")).toBe("/app/src/main.ts");
  expect(site("/home/me/x/a.ts")).toBe("~/x/a.ts");
  const outside = site("/build/work/lib/src/start.ts");
  expect(outside).toMatch(/^\/app\/external-[0-9a-f]{8}\/lib\/src\/start\.ts$/);
  expect(outside).toBe("/app/" + sourceTextPaths("/build/work/app", (folder) => folder === "/build/work/lib")("/build/work/lib/src/start.ts"));
  // Without a text root, or with one the map does not cover, a path no entry covers stays as it is (the map's own rule).
  expect(sourceSitePaths(map, null, () => false)("/build/work/lib/src/start.ts")).toBe("/build/work/lib/src/start.ts");
  expect(sourceSitePaths(map, "/elsewhere", () => false)("/build/work/lib/src/start.ts")).toBe("/build/work/lib/src/start.ts");
  expect(sourceSitePaths([], "/build/work/app", () => false)("/build/work/lib/src/start.ts")).toBe("/build/work/lib/src/start.ts");
});
