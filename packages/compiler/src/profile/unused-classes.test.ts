import { expect, test } from "vitest";
import { unusedClasses } from "./unused-classes.js";

const body = `  draw() {\n${"    this.calls += 1;\n".repeat(300)}  }\n`;
const text = `class Used {\n  constructor() { this.calls = 0; }\n${body}}
class Fallback {\n  constructor() { this.calls = 0; }\n${body}}
class Bare {\n${body}}
class Static {\n  constructor() { this.calls = 0; }\n  static of() { return 1; }\n${body}}
class Small {\n  constructor() { this.calls = 0; }\n}
`;
const at = (cls: string, member: string): number => text.indexOf(member, text.indexOf(`class ${cls} `));

test("lists the large classes whose constructor was compiled and never ran", () => {
  const functions = ["Used", "Fallback", "Static", "Small"].map((c) => ({ start: at(c, "constructor"), reached: c === "Used" }));
  functions.push({ start: at("Static", "static of"), reached: true }, { start: at("Bare", "draw"), reached: false }, { start: at("Fallback", "draw"), reached: false });
  expect(unusedClasses("lib.js", text, functions)).toEqual([{ class: "Fallback", bytes: expect.any(Number) }]);
});

test("says nothing of a class the build left out of the program", () => {
  expect(unusedClasses("lib.js", text, [])).toEqual([]);
});
