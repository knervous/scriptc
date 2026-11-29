import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { entryFunctionExports, requestedThreads } from "./thread-build.js";

test("requestedThreads reads the last threads= entry of a list, or the parsed request", () => {
  expect(requestedThreads(undefined)).toBe(undefined);
  expect(requestedThreads("auto")).toBe(undefined);
  expect(requestedThreads("eh=legacy, threads=shared")).toBe("shared");
  expect(requestedThreads("threads=shared,threads=off")).toBe("off");
  expect(requestedThreads({ preset: "auto", threads: "auto" })).toBe("auto");
});

test("entryFunctionExports lists the plain exported functions, in source order", () => {
  const dir = mkdtempSync(join(tmpdir(), "scriptc-thread-exports-"));
  try {
    const file = join(dir, "entry.ts");
    writeFileSync(file, [
      "export function b(x: number): number { return x; }",
      "export async function later(): Promise<void> {}",
      "export function* gen(): Generator<number> { yield 1; }",
      "export default function fallback(): void {}",
      "export function main(): void {}",
      "export declare function ambient(): void;",
      "function a(): void {}",
      "function hidden(): void {}",
      "export const value = 1;",
      "export { a };",
      "export { hidden as renamed };",
      "export type { T } from './t';",
      ""].join("\n"));
    expect(entryFunctionExports(file)).toEqual(["b", "a"]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
