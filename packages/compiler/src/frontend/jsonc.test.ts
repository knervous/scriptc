import { expect, test } from "vitest";
import { parseJsonc, stripJsonc } from "./jsonc.js";
import { projectDeclarationRoots } from "./browser-target.js";

test("comments are found by scanning: a slash-star or slash-slash inside a string stays text", () => {
  const text = `{
  // a line comment
  "paths": { "@app/*": ["./src/*"], "@/*": ["../lib/*"] },
  "url": "https://example.invalid/x", /* a block comment after the keys */
  "list": [1, 2,],
}`;
  expect(parseJsonc(text)).toEqual({ paths: { "@app/*": ["./src/*"], "@/*": ["../lib/*"] }, url: "https://example.invalid/x", list: [1, 2] });
  expect(stripJsonc('"a\\"/*b"')).toBe('"a\\"/*b"');
  expect(parseJsonc("{ not json")).toBe(null);
});

/** A small in-memory tree: files by absolute path. */
function tree(files: Record<string, string>) {
  const read = (p: string) => files[p];
  const list = (dir: string) => {
    const names = new Map<string, boolean>();
    for (const path of Object.keys(files)) {
      if (!path.startsWith(dir + "/")) continue;
      const rest = path.slice(dir.length + 1);
      const slash = rest.indexOf("/");
      names.set(slash < 0 ? rest : rest.slice(0, slash), slash >= 0);
    }
    return [...names].map(([name, dir]) => ({ name, dir }));
  };
  return { read, list };
}

test("declaration roots: include files, directories, globs, and an include inherited through extends", () => {
  const { read, list } = tree({
    "/w/base/tsconfig.json": `{ "include": ["types", "../shared/env.d.ts", "src/**/*.ts"] /* "@x/*" */ }`,
    "/w/base/types/a.d.ts": "",
    "/w/base/src/deep/b.d.ts": "",
    "/w/base/src/c.ts": "",
    "/w/shared/env.d.ts": "",
    "/w/shared/other.d.ts": "",
    "/w/app/tsconfig.json": `{ "extends": "../base/tsconfig.json" }`,
  });
  const own = projectDeclarationRoots("/w/base/tsconfig.json", read, list).sort();
  expect(own).toEqual(["/w/base/src/deep/b.d.ts", "/w/base/types/a.d.ts", "/w/shared/env.d.ts"]);
  expect(projectDeclarationRoots("/w/app/tsconfig.json", read, list).sort()).toEqual(own);
});
