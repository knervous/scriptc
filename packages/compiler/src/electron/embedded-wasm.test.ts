import { expect, test } from "vitest";
import { embeddedWasmModules } from "./embedded-wasm.js";

/** A module with one custom section holding `name`. */
const module = (name: string): Buffer => Buffer.from([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0, 0, name.length + 1, name.length, ...Buffer.from(name)]);
const program = (...parts: string[]): Buffer => Buffer.from(parts.join("\0"), "latin1");

test("finds each module once, whatever its padding", () => {
  const all = ["a", "ab", "abc"].map(module);
  expect(embeddedWasmModules(program("text", ...all.map((m) => m.toString("base64")), all[0]!.toString("base64"), "more"))).toEqual(all);
});

test("leaves out text that only begins like a module", () => {
  const cut = module("abcdef").subarray(0, 12).toString("base64");
  expect(embeddedWasmModules(program("AGFzbQEAAAA=", "AGFzbQEAAAAB", cut))).toEqual([]);
});
