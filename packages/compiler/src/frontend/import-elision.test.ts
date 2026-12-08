import { describe, expect, it } from "vitest";
import { rewriteTypeOnlyImports } from "./import-elision.js";
import { parseSourceFile } from "./ts7/source-parser-node.js";

const elide = (text: string): string | null => rewriteTypeOnlyImports("/a.ts", text, parseSourceFile as never);

describe("imports TypeScript's emit drops", () => {
  it("respells an import used only in types", () => {
    expect(elide(`import { A } from "./a";\nlet x: A | null = null;`)).toBe(`import type { A } from "./a";\nlet x: A | null = null;`);
    expect(elide(`import * as ns from "./a";\nclass C implements ns.I { f?: ns.T }`)).toContain("import type * as ns");
  });
  it.each([
    ["a side-effect import", `import "./a";`],
    ["an import of nothing", `import {} from "./a";`],
    ["a re-export", `export * from "./a"; export { B } from "./b";`],
    ["an enum's member", `import { E } from "./a"; let x: E = E.One;`],
    ["a namespace's member", `import { N } from "./a"; export const x: N.T = N.make();`],
    ["a base class", `import { B } from "./a"; class C extends B<string> {}`],
    ["a decorator", `import { dec } from "./a"; @dec class C {}`],
    ["a parameter decorator", `import { IService } from "./a"; class C { constructor(@IService readonly s: IService) {} }`],
    ["an exported name", `import { A } from "./a"; export { A };`],
    ["an import alias", `import * as N from "./a"; import B = N.B; export const x = new B();`],
    ["instanceof", `import { A } from "./a"; export const is = (x: unknown): x is A => x instanceof A;`],
    ["one name of several used as a value", `import { A, b } from "./a"; export const x: A = b;`],
  ])("keeps %s", (_what, text) => { expect(elide(text)).toBeNull(); });
});
