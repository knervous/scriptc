import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { compile } from "../index.js";
import { setBrowserTarget, setLlvmLane, setUndefinedSlots, setWasmGcLane, undefinedSlots } from "./browser-target.js";

// Undefined slots (a `number` or `string` slot holding JavaScript's undefined) are a WasmGC representation: the WasmGC
// emitter answers their libcalls (str.text, str.undefined, num.undefined, ...) and the LLVM backend has none of them.
// A page program (browser) built for the LLVM lane must lower without them, as it did before they were on by default.

describe("undefined slots by lane", () => {
  afterEach(() => {
    setBrowserTarget(false);
    setLlvmLane(false);
    setWasmGcLane(false);
    setUndefinedSlots(true);
  });

  test("a page program on the LLVM lane has no undefined slots; WasmGC builds and analysis keep them", () => {
    setUndefinedSlots(true);
    setBrowserTarget(true);
    setWasmGcLane(false);
    setLlvmLane(true);
    expect(undefinedSlots()).toBe(false);
    setLlvmLane(false);
    setWasmGcLane(true);
    expect(undefinedSlots()).toBe(true);
    setWasmGcLane(false);
    expect(undefinedSlots()).toBe(true);
  });
});

async function pageProgramLlvm(source: string): Promise<{ ok: boolean; text: string }> {
  const dir = await mkdtemp(join(tmpdir(), "scriptc-browser-llvm-"));
  try {
    const entry = join(dir, "main.ts"),
      output = join(dir, "main.ll");
    await writeFile(entry, source);
    const result = await compile(entry, {
      outDir: dir, outPath: output, outputKind: "llvm", optimization: "dev",
      browser: true, dynModel: "native", hostHandles: true, interfaceClassArms: true,
    } as never);
    if (!result.ok) return { ok: false, text: result.diagnostics.map((d) => `${d.code}: ${d.message}`).join("\n") };
    return { ok: true, text: await readFile(output, "utf8") };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test("a page program's templates over compiled and page strings lower on the LLVM lane", async () => {
  const r = await pageProgramLlvm([
    `const el = document.createElement("div");`,
    `document.body.appendChild(el);`,
    `const name: string = ["a", "b"][Math.floor(Math.random() * 2)]!;`,
    "console.log(`local ${name}`);",
    "console.log(`page ${el.tagName} ${getComputedStyle(el).display}`);",
    "console.log(`number ${el.getBoundingClientRect().width}`);",
  ].join("\n"));
  expect(r.text).not.toMatch(/SC3001/);
  expect(r.ok).toBe(true);
}, 120_000);
