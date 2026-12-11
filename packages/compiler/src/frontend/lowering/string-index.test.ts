import { expect, it } from "vitest";
import * as ts from "../ts7/adapter.js";
import { parseSourceFile } from "../ts7/source-parser-node.js";
import { walkPreorder } from "../ts7/ast.js";
import { tellsMissingUnit } from "./string-index.js";

const tells = (text: string): boolean => {
  let found: boolean | undefined;
  walkPreorder(parseSourceFile("/v/a.ts", text, "ts") as unknown as ts.Node, (node) => {
    if (found === undefined && ts.isElementAccessExpression(node)) found = tellsMissingUnit(node);
    return undefined;
  });
  return found!;
};

it("knows the uses of s[i] in which undefined and an empty text differ", () => {
  for (const use of ["s[i] + x", "`${s[i]}`", "typeof s[i]", "(s[i])!.length", "s[i]?.at(0)", "s[i] ?? x", "s[i] === undefined", "x !== s[i]", 's[i] === ""', 's[i] < "a"', '"z" >= s[i]', "s[i] > x"]) expect(tells(use), use).toBe(true);
  for (const use of ["s[i] ? 1 : 2", "x ?? s[i]", 's[i] === "a"', '"b" != s[i]', 's[i] >= "0"', '"9" <= s[i]', "f(s[i])", "x = s[i]"]) expect(tells(use), use).toBe(false);
});
