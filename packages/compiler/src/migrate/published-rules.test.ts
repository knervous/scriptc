import { expect, test } from "vitest";
import { profileParamEdits } from "./profile-rules.js";
import { comparePublished, publishedParams, publishedSignatures } from "./published-rules.js";

const types = publishedSignatures([["a.d.ts", `
  export function clamp(value: number, low: number, high?: number): number;
  export function pad(text: string, width: number): string;
  export function pad(text: string, fill: string): string;
  export class Box { grow(by: number): this; name(text: string, parts: string[]): void }
  export interface Maker { make(size: number): void }`]]);

test("the parameters every declaration requires as one primitive", () => {
  expect([...types]).toEqual([["clamp", ["number", "number", null]], ["pad", ["string", null]], ["Box.grow", ["number"]], ["Box.name", ["string", null]], ["Maker.make", ["number"]]]);
});

test("matched to JavaScript by name, and compared with a run", () => {
  const js = "export function clamp(value, low, high) {}\nexport class Box { grow(by) {} name(text, parts) {} }\nfunction outer() { function pad(text) {} }\n";
  const found = publishedParams("a.js", js, types);
  expect(found.map((p) => `${js.slice(p.start, p.start + 12)} ${p.param}: ${p.type}`)).toEqual([
    "export funct value: number", "export funct low: number", "grow(by) {}  by: number", "name(text, p text: string"]);
  const r = comparePublished(found, [{ ...found[0]!, type: "int32" }, { ...found[1]!, type: undefined, kinds: ["number", "undefined"] } as never, { ...found[2]!, type: "string" }]);
  expect([r.agreed.length, r.unseen.length, r.differ.map((d) => d.saw)]).toEqual([1, 1, ["number | undefined", "string"]]);
});

test("a parameter the file's own JSDoc types is marked", () => {
  const js = "/** Keeps a number in range.\n * @param {number} value - The number.\n * @param low - The least.\n */\nexport function clamp(value, low) {}\n";
  expect(publishedParams("a.js", js, types).map((p) => [p.param, p.documented])).toEqual([["value", true], ["low", undefined]]);
});

test("a function that has a comment keeps it, and gets its types at the parameters", () => {
  const js = [
    "/** Keeps a number in range.\n * @param low - The least.\n */\nexport function clamp(value, low) {}",
    "/** @type {(text: string) => string} */\nexport function pad(text) {}",
    "export class Box {\n  /** @param {number} by */\n  grow(by) {}\n  name(text) {}\n}\n"].join("\n");
  const sites = publishedParams("/a/lib.mjs", js, types).map((p) => ({ ...p, declaredIn: "lib.d.mts" }));
  const edits = profileParamEdits("/a", sites, () => js, true);
  const out = [...edits].sort((a, b) => b.start - a.start).reduce((t, e) => t.slice(0, e.start) + e.text + t.slice(e.end), js);
  expect(out).toBe(js.replace("clamp(value, low)", "clamp(/** @type {number} */ value, /** @type {number} */ low)").replace("  name(text)", "  /** @param {string} text */\n  name(text)"));
  expect(edits[0]!.summary).toBe("'value' number in 'clamp', from lib.d.mts (JSDoc)");
});
