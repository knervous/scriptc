// project-gen's TypeScript copies write a module's ES5 classes (a constructor function and its prototype's methods) as
// classes laid out as one would write them, and only where the class means the same.
import { afterAll, expect, test } from "vitest";
import { closeSourceParser, parseSourceFile } from "../frontend/ts7/source-parser-node.js";
import { applyEdits } from "../migrate/engine.js";
import { prototypeClasses } from "./ts-copy-classes.js";

afterAll(() => closeSourceParser());

const classes = (text: string, elsewhere: string | null = null) =>
  prototypeClasses("/virtual/m.ts", text, parseSourceFile("/virtual/m.ts", text, "ts") as never, () => elsewhere);

const MODULE = `import { pad } from "./util.js";
/** A plant. */
function Plant(sku, opts) {
  opts = opts || {};
  this.sku = sku;
  this.tags = [];
}
Plant.prototype.label = function () {
  return pad(this.sku) + this.extra;
};
// A plant sold young.
function Seedling(sku, opts) {
  Plant.call(this, sku, opts);
  this.weeks = opts.weeks;
}
Seedling.prototype = Object.create(Plant.prototype);
Seedling.prototype.constructor = Seedling;
Seedling.prototype.label = function label2() {
  return Plant.prototype.label.call(this) + this.weeks + this.sku;
};
function helper(x) { return x; }
export { Plant, Seedling, helper };
`;

test("an ES5 class and its subclass become classes, laid out as written by hand", () => {
  const r = classes(MODULE);
  expect(r.refused).toBeNull();
  const out = applyEdits(MODULE, r.edits);
  // Each field on its own line, the members one step in, the class's `}` on its own line; the comments stay with them.
  expect(out).toContain(`/** A plant. */
class Plant {
  declare sku: any;
  declare tags: any;
  declare extra: any;

  constructor(sku, opts) {
    opts = opts || {};
    this.sku = sku;
    this.tags = [];
  }
  label() {
    return pad(this.sku) + this.extra;
  }
}
// A plant sold young.`);
  // The subclass: its base by extends, the base's constructor call as super(), its prototype's set-up lines gone; a
  // field the base declares is not declared again. The base's method called on the instance through its prototype is
  // the base's method: super.
  expect(out).toContain(`class Seedling extends Plant {
  declare weeks: any;

  constructor(sku, opts) {
    super(sku, opts);
    this.weeks = opts.weeks;
  }
  label() {
    return super.label() + this.weeks + this.sku;
  }
}
function helper(x) { return x; }`);
  expect(r.classes.map((c) => [c.name, c.base ?? null, c.methods.join(","), c.fields.join(",")])).toEqual([
    ["Plant", null, "label", "sku,tags,extra"], ["Seedling", "Plant", "label", "weeks"]]);
  expect(r.assumptions).toEqual(expect.arrayContaining(["nothing lists the methods of 'Plant.prototype' (a class's methods are not enumerable)"]));
});

test("a class whose constructor assigns its fields first has them as fields, in that order; its subclass too", () => {
  const text = `function Plant(sku, opts) {
  opts = opts || {};
  this.sku = sku;
  this.price = opts.price;
  this.label = this.sku + "!";
}
Plant.prototype.show = function () { return this.label + this.price; };
function Seedling(sku, opts) {
  Plant.call(this, sku, opts);
  this.weeks = opts.weeks;
}
Seedling.prototype = Object.create(Plant.prototype);
Seedling.prototype.show = function (n) { return Plant.prototype.show.call(this, n) + this.weeks; };
function Shelf(name) {
  register(this);
  this.name = name;
}
Shelf.prototype.show = function () { return this.name; };
function Late() { this.a = 1; }
Late.prototype.set = function () { this.b = 2; };
function register(x) { return x; }
export { Plant, Seedling, Shelf, Late };
`;
  const r = classes(text);
  expect(r.refused).toBeNull();
  const out = applyEdits(text, r.edits);
  expect(out).toContain("class Plant {\n  sku!: any;\n  price!: any;\n  label!: any;\n\n  constructor(sku, opts) {");
  expect(out).toContain("class Seedling extends Plant {\n  weeks!: any;\n\n  constructor(sku, opts) {");
  expect(out).toContain("  show(n) { return super.show(n) + this.weeks; }\n}");
  // The instance is handed out before its field is assigned; a field only a method assigns: declared.
  expect(out).toContain("class Shelf {\n  declare name: any;\n\n  constructor(name) {");
  expect(out).toContain("class Late {\n  declare a: any;\n  declare b: any;\n\n  constructor() {");
});

test("a subclass of a base whose constructor hands out its instance keeps declared fields", () => {
  const text = `function A(x) { this.x = x; this.init(); }
A.prototype.init = function () {};
function B(x) { A.call(this, x); this.y = 1; }
B.prototype = Object.create(A.prototype);
B.prototype.init = function () { this.y = 2; };
export { A, B };
`;
  const out = applyEdits(text, classes(text).edits);
  // A's own field is assigned before the call; B's would be reset after it by its definition.
  expect(out).toContain("class A {\n  x!: any;\n\n  constructor(x) { this.x = x; this.init(); }\n  init() {}\n}");
  expect(out).toContain("class B extends A {\n  declare y: any;\n\n  constructor(x) { super(x); this.y = 1; }");
});

test("a line that starts inside a template literal keeps its text", () => {
  const text = "function T(a) {\n  this.a = a;\n}\nT.prototype.say = function () {\n  return `line one\nline two ${this.a}\n  kept`;\n};\nexport { T };\n";
  const out = applyEdits(text, classes(text).edits);
  expect(out).toContain("  say() {\n    return `line one\nline two ${this.a}\n  kept`;\n  }\n}");
});

test.each([
  ["it is called without new", `function A() { this.x = 1; }\nA.prototype.f = function () { return 1; };\nvar a = A();\n`, /'A' is called without new/],
  ["it is called through call", `function A() { this.x = 1; }\nA.prototype.f = function () { return 1; };\nvar o = {}; A.call(o);\n`, /'A' is called without new/],
  ["a static is assigned", `function A() {}\nA.prototype.f = function () { return 1; };\nA.count = 0;\n`, /'A' has a static member assigned/],
  ["its prototype changes elsewhere", `function A() {}\nA.prototype.f = function () { return 1; };\nvar x = 1;\nA.prototype.g = function () { return 2; };\n`, /'A\.prototype' is changed away from its class/],
  ["code before it reaches it", `var a = make();\nfunction make() { return new A(); }\nfunction A() {}\nA.prototype.f = function () { return 1; };\n`, /'A' is used before its declaration runs/],
  ["its constructor returns an object", `function A() { return { x: 1 }; }\nA.prototype.f = function () { return 1; };\n`, /the constructor of 'A' returns a value/],
  ["a subclass does not call its base first", `function A() {}\nA.prototype.f = function () {};\nfunction B() { this.y = 1; A.call(this); }\nB.prototype = Object.create(A.prototype);\n`, /does not start by calling A/],
])("no class is written when %s", (_what, text, why) => {
  const r = classes(text);
  expect(r.refused).toMatch(why);
  expect(r.edits).toEqual([]);
});

test("an importer calling the class without new keeps the module as it is", () => {
  expect(classes(MODULE, "main.js:3").refused).toBe("'Plant' is called without new in main.js:3");
});
