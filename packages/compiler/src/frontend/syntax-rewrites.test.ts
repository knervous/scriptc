import { expect, test } from "vitest";
import { rewriteHoistedMemberKeys, rewriteRegisteredMemberKeys } from "./hoisted-member-keys.js";
import { rewriteTypeOnlyImports } from "./import-elision.js";
import { rewriteStaticBlockFields } from "./static-block-fields.js";
import { rewriteComputedErrorBases } from "./computed-error-base.js";
import { rewriteAsyncMethodBodies } from "./async-method-bodies.js";
import { rewriteDecoratedMembers } from "./decorated-members.js";
import { mayDecorateParameter, rewriteLegacyDecorators } from "./legacy-decorators.js";
import { parseSourceFile } from "./ts7/source-parser-node.js";

test("constructor parameter decorators become calls after the class, last parameter first", () => {
  expect(rewriteLegacyDecorators("/v/a.ts", "class P { constructor(@A private a: A, @B b: B) {} }\nnext();", parseSourceFile))
    .toBe("class P { constructor(   private a: A,    b: B) {} } B(P, undefined, 1); A(P, undefined, 0);\nnext();");
});
test("a class expression runs them in a static block, and member decorators stay", () => {
  expect(rewriteLegacyDecorators("/v/a.ts", "const c = class { constructor(@A a: A) {} };", parseSourceFile))
    .toBe("const c = class { constructor(   a: A) {}  static { A(this, undefined, 0); } };");
  expect(rewriteLegacyDecorators("/v/a.ts", "class P { @memo get x() { return 1; } }", parseSourceFile)).toBeNull();
});
test("only a text whose `@` may decorate a constructor's parameter is parsed for one", () => {
  const cls = (parameter: string): string => `class P { constructor(${parameter}) {} }`;
  for (const text of [
    cls("@A a: A"), cls("a: A, @B() b: B"), cls("@A @B b: B"), cls("private @A a: A"), cls("/* c */ @A a: A"),
    cls("// a note\n  @A a: A"), cls("// 'quoted'\n@A a: A"), cls("// starred *\n  @A a: A"), `import a from "@x/a";\n/** @see a */\n${cls("@A a: A")}`,
    'class P { "constructor"(@A a: A) {} }', "class P { \\u0063onstructor(@A a: A) {} }",
  ]) expect(mayDecorateParameter(text), text).toBe(true);
  for (const text of [
    "@memo class P {}", 'import a from "@x/a";', `import a from "@x/a";\n${cls("a: A")}`, `${cls("a: A")}\n/** @returns one */ f();`,
    `${cls("a: A")}\n/**\n * @param a first\n   @internal */`.replace("   @internal", " * @internal"), `${cls("a: A")}\n// @ts-expect-error\nf();`,
    `${cls("a: A")}\nconst m = import('@x/b');`,
  ]) expect(mayDecorateParameter(text), text).toBe(false);
});

test("an import used only in types becomes a type import, and one used as a value or a base stays", () => {
  const src = 'import { T } from "./t.js";\nimport { Base } from "./b.js";\nimport { f } from "./f.js";\nclass C extends Base<T> implements T { x: T = f(); }';
  expect(rewriteTypeOnlyImports("/v/a.ts", src, parseSourceFile)).toBe(src.replace("import { T }", "import type { T }"));
  expect(rewriteTypeOnlyImports("/v/a.ts", 'import { f } from "./f.js";\nexport { f };', parseSourceFile)).toBeNull();
});
test("a symbol key hoisted into the next member's name is respelled, unless its temporary is used otherwise", () => {
  const src = 'var _a;\nclass B { constructor() { this[_a] = "B"; } [(_a = Symbol.toStringTag, Symbol.iterator)]() {} }';
  expect(rewriteHoistedMemberKeys(src)).toBe('var _a;\nclass B { constructor() { this[Symbol.toStringTag] = "B"; } [Symbol.iterator]() {} }');
  expect(rewriteHoistedMemberKeys(`${src}\nlog(_a);`)).toBeNull();
});
test("a method keyed by Symbol.for in place takes its key from a constant at the top of the file", () => {
  expect(rewriteRegisteredMemberKeys('// top\nimport "a";\nclass B { [Symbol.for("x.y")]() {} [Symbol.for(\'x.y\')] = 1; }'))
    .toBe('// top\nconst $registeredKey0 = Symbol.for("x.y"); import "a";\nclass B { [$registeredKey0]() {} [Symbol.for(\'x.y\')] = 1; }');
  expect(rewriteRegisteredMemberKeys('const k = Symbol.for("x");')).toBeNull();
});
test("a member key kept in a temporary before the hoisted one is respelled too", () => {
  expect(rewriteHoistedMemberKeys('var _a, _b;\nclass B { constructor() { this[_a] = "B"; } [(_b = Symbol.iterator, _a = Symbol.toStringTag, _b)]() {} }'))
    .toBe('var _a, _b;\nclass B { constructor() { this[Symbol.toStringTag] = "B"; } [Symbol.iterator]() {} }');
});
test("a static block that assigns one field is that field, and a class argument of a module statement is named", () => {
  const out = rewriteStaticBlockFields("/v/a.js", "class T {\n  static {\n    this.n = 0;\n  }\n  static { this.a = 1; this.b = 2; }\n}", parseSourceFile)!;
  expect(out.split("\n").map((line) => line.trim())).toEqual(["class T {", "static", "n = 0;", "", "static { this.a = 1; this.b = 2; }", "}"]);
  expect(rewriteStaticBlockFields("/v/a.js", "register(class A { static { this.a = 1; this.b = 2; } }, 3);", parseSourceFile))
    .toBe("const $argumentClass0 = class A { static { this.a = 1; this.b = 2; } }; register($argumentClass0, 3);");
  // A constructor that reads the field while it is being made keeps the block.
  expect(rewriteStaticBlockFields("/v/a.js", "class N { static { this.None = new N(); } constructor() { this.next = N.None; } }", parseSourceFile)).toBeNull();
  expect(rewriteStaticBlockFields("/v/a.js", "export const a = new class A { static { this.x = 1; this.y = 2; } }(5);", parseSourceFile))
    .toBe("const $newClass0 = class A { static { this.x = 1; this.y = 2; } }; export const a = new $newClass0(5);");
  expect(rewriteStaticBlockFields("/v/a.js", "register(class A { run() {} });\nclass B { static make() {} }", parseSourceFile)).toBeNull();
});

test("a class's async method runs its body in an async arrow", () => {
  const rewrite = (text: string) => rewriteAsyncMethodBodies("/v/a.js", text, parseSourceFile);
  expect(rewrite("class A { async run(x, y = 1) {\n  return x;\n} }")).toBe("class A {       run(x, y = 1) { return (async () => {\n  return x;\n})(); } }");
  expect(rewrite("class A { async run(x = f()) {} static async make() {} async *each() {} async all() { return arguments.length; } }")).toBeNull();
  expect(rewrite("const o = { async run() {} }; class B {}")).toBeNull();
});

test("in typed source only a class inside a function that extends another does, with the method's result type", () => {
  const rewrite = (text: string) => rewriteAsyncMethodBodies("/v/a.ts", text, parseSourceFile, "ts");
  expect(rewrite("function f() { return new class extends A { protected override async run(x: number): Promise<\n  void> { await x; } }; }"))
    .toBe("function f() { return new class extends A { protected override       run(x: number): Promise<\n  void> { return (async (): Promise< void> => { await x; })(); } }; }");
  expect(rewrite("class B extends A { async run() {} } function f() { return class { async run() {} }; } const g = () => class extends A { static async run() {} };")).toBeNull();
});

test("a class inside a function, used by a function above it, becomes a constant", () => {
  const rewrite = (text: string) => rewriteStaticBlockFields("/v/a.js", text, parseSourceFile);
  expect(rewrite("((E) => {\n  function make() { return new Later(); }\n  class Later { }\n  E.make = make;\n})({});"))
    .toBe("((E) => {\n  function make() { return new Later(); }\n  const Later = class  { };\n  E.make = make;\n})({});");
  expect(rewrite("((E) => {\n  class First { }\n  E.make = () => new First();\n})({});")).toBeNull();
});

test("a method or accessor decorated on the prototype forwards to the decorated descriptor, and lines keep their numbers", () => {
  const rewrite = (text: string) => rewriteDecoratedMembers("/v/a.js", text, parseSourceFile);
  const out = rewrite('class F {\n  get on() { return 1; }\n  run(x) {}\n}\n__decorateClass([\n  memo\n], F.prototype, "on", 1);\n__decorate([a, b], F.prototype, "run", null);\nend();')!;
  const lines = out.split("\n");
  expect(lines[1]).toMatch(/^  get \$undecorated\$F\$on\$\w{4}\(\) \{ return 1; \}$/);
  expect(lines[3]).toBe(" get on() { return $decorated0.get.call(this); }  run(...args) { return $decorated1.value.apply(this, args); } }");
  expect(lines[4]).toBe("const $decorated0 = ((target, key, d) => { for (const decorate of [");
  expect(lines[8]).toBe("end();");
  expect(rewrite('class F { x = 1; static s() {} }\n__decorateClass([a], F.prototype, "x", 2);\n__decorateClass([a], F, "s", 1);')).toBeNull();
});

test("an empty class on a base chosen at run time constructs an Error base directly", () => {
  const rewrite = (text: string) => rewriteComputedErrorBases("/v/a.js", text, parseSourceFile);
  const made = (rest: string, choice = "p?.Parent ?? Object") => `function make(p) {\n  const Base = ${choice};\n  class D extends Base {\n  }\n  Object.defineProperty(D, "name", { value: "N" });\n  ${rest}\n}`;
  expect(rewrite(made("return () => new D(p.x);"))).toBe(
    made("return () => (Base === Error || Base?.prototype instanceof Error ? new Base(p.x) : new D(p.x));"));
  expect(rewrite(made("return new D;", "(p ? p.Parent : Object)"))).toContain("? new Base() : new D);");
  // Any other use of the class, a known base, a second variable of the base's name, or an argument holding code: left alone.
  expect(rewrite(made("return [new D(), D];"))).toBeNull();
  expect(rewrite(made("return new D();", "Other"))).toBeNull();
  expect(rewrite(made("return (Base) => new D();"))).toBeNull();
  expect(rewrite(made("return new D(() => 1);"))).toBeNull();
  expect(rewrite("const Base = p ?? Object;\nclass D extends Base {}\nnew D();")).toBeNull();
});
