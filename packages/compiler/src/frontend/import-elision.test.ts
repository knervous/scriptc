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
    ["a parameter", `import { make } from "./a";\nlet held: typeof make; export function set(make: typeof held): void { held = make; }`],
    ["a destructured parameter", `import { make } from "./a";\nlet held: typeof make; export const set = ({ make }: { make: typeof held }): void => { held = make; };`],
    ["a local", `import { make } from "./a";\nexport function f(g: typeof make): void { const make = g; make(); }`],
    ["a member", `import { make } from "./a";\nexport class C { make: typeof make | null = null; f(): void { this.make?.(); } }`],
  ])("respells an import hidden by %s of the same name", (_what, text) => { expect(elide(text)).toContain("import type { make }"); });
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
    ["a name read beside a function that hides it", `import { a } from "./a"; export const f = (a: number) => a; export const x = a;`],
    ["a computed member name", `import { key } from "./a"; export class C { [key] = 1; }`],
    ["a shorthand property", `import { a } from "./a"; export const x = { a };`],
    ["a parameter decorator of the parameter's name", `import { s } from "./a"; class C { constructor(@s s: number) {} }`],
    ["one name of several used as a value", `import { A, b } from "./a"; export const x: A = b;`],
  ])("keeps %s", (_what, text) => { expect(elide(text)).toBeNull(); });
});
