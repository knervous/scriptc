import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { analyzeKernels } from "./analysis.js";
import { emitKernelSidecars } from "./emit.js";

const repo = join(import.meta.dirname, "../../../../..");
const LIB = "/p/kernel.ts";
const libText = readFileSync(join(repo, "packages/intrinsics/kernel.ts"), "utf8");
const program = (main: string, extra: Record<string, string> = {}) =>
  new Map<string, string>([[LIB, libText], ["/p/main.ts", `import { kernel } from "./kernel.ts";\n${main}`], ...Object.entries(extra)]);
const one = (main: string, extra?: Record<string, string>) => analyzeKernels(program(main, extra));
const refusal = (main: string, extra?: Record<string, string>): string => {
  const a = one(main, extra);
  expect(a.accepted).toEqual([]);
  expect(a.refused).toHaveLength(1);
  expect(a.refused[0]!.code).toBe("SC3020");
  return a.refused[0]!.message;
};

describe("kernel analysis: accepted bodies", () => {
  test("an exact integer map: truncated sums wrap, products go through Math.imul, shifts mask their count", () => {
    const a = one(`kernel({ name: "k" }, (i: number, io: { a: Uint32Array; b: Int32Array }) => {
      io.b[i] = (io.a[i] + io.b[i]) | 0;
      io.a[i] = Math.imul(io.a[i], 3) >>> (i & 7);
    });`);
    expect(a.refused).toEqual([]);
    expect(a.accepted[0]!.body.join("\n")).toBe([
      "  k_b[u32(i)] = ((bitcast<i32>(k_a[u32(i)]) + k_b[u32(i)]) | 0i);",
      "  k_a[u32(i)] = (bitcast<u32>((bitcast<i32>(k_a[u32(i)]) * 3i)) >> (bitcast<u32>(((i & 7i))) & 31u));",
    ].join("\n"));
    expect(a.accepted[0]!.bindings.map((b) => [b.name, b.access, b.reads])).toEqual([["a", "read_write", [{ scale: 1, min: 0, max: 0 }]], ["b", "read_write", [{ scale: 1, min: 0, max: 0 }]]]);
  });

  test("affine reads with a loop counter record their range; module constants inline", () => {
    const a = one(`const TAPS = 3;
    kernel({ name: "k" }, (i: number, io: { src: Int32Array; dst: Int32Array }) => {
      let s = 0;
      for (let k = 0; k < TAPS; k++) s = (s + io.src[2 * i + k - 1]) | 0;
      io.dst[i] = s;
    });`);
    expect(a.refused).toEqual([]);
    expect(a.accepted[0]!.bindings[0]!.reads).toEqual([{ scale: 2, min: -1, max: 1 }]);
  });

  test("a relaxed kernel widens an integer local that receives a float", () => {
    const a = one(`kernel({ name: "k", precision: "relaxed" }, (i: number, io: { x: Float32Array }) => {
      let acc = 0;
      for (let k = 0; k < 4; k++) acc += io.x[i] * k;
      io.x[i] = acc / 4;
    });`);
    expect(a.refused).toEqual([]);
    expect(a.accepted[0]!.body[0]).toBe("  var v_acc_0: f32 = 0.0f;");
  });

  test("a layout view's struct comes from its accessors, with padding for the fields WGSL cannot hold", () => {
    const view = `export class PView {
      readonly view: DataView;
      constructor(b: Uint8Array) { this.view = new DataView(b.buffer); }
      getA(i: number): number { return this.view.getFloat32(i * 16 + 0, true); }
      setA(i: number, v: number): void { this.view.setFloat32(i * 16 + 0, v, true); }
      getTag(i: number): number { return this.view.getUint16(i * 16 + 4, true); }
      getN(i: number): number { return this.view.getUint32(i * 16 + 8, true); }
    }`;
    const a = one(`import { PView } from "./p.gen.ts";
      kernel({ name: "k", precision: "relaxed" }, (i: number, io: { p: PView }) => { io.p.setA(i, io.p.getA(i) + io.p.getN(i)); });`, { "/p/p.gen.ts": view });
    expect(a.refused).toEqual([]);
    const { wgsl, manifest } = emitKernelSidecars(a, "main.kernels.wgsl", (f) => f.slice(3));
    expect(wgsl).toContain("struct P {\n  a: f32,\n  _pad0: array<u32, 1>,\n  n: u32,\n  _pad1: array<u32, 1>,\n}");
    expect(wgsl).toContain("const_assert P_N >= P_A + 4u && P_N % 4u == 0u && P_N + 4u <= P_STRIDE;");
    expect(manifest.kernels[0]!.bindings[0]).toMatchObject({ name: "p", kind: "record", access: "read_write", struct: "P", stride: 16 });
    expect(manifest.kernels[0]!.source).toEqual({ file: "main.ts", line: 3 });
  });

  test("integer scalars are declared, and a destructured or aliased binding reads as the binding", () => {
    const a = one(`kernel({ name: "k", scalars: { s: "i32" } }, (i: number, { a, s }: { a: Int32Array; s: number }) => { a[i] = (a[i] ^ s) | 0; });`);
    expect(a.refused).toEqual([]);
    const { manifest } = emitKernelSidecars(a, "x.wgsl", (f) => f);
    expect(manifest.kernels[0]!.params.fields).toEqual([{ name: "n", type: "u32", offset: 0 }, { name: "rows", type: "u32", offset: 4 }, { name: "s", type: "i32", offset: 8 }]);
  });
});

describe("kernel analysis: refusals name the construct", () => {
  const exact = (body: string, bindings = "a: Int32Array; b: Int32Array") => `kernel({ name: "k" }, (i: number, io: { ${bindings} }) => { ${body} });`;
  test.each([
    ["io.a[i] = io.a[i] + io.b[i] > 5 ? 1 : 0;", "a comparison of an untruncated integer sum (truncate with | 0 first)"],
    ["io.a[i] = (io.a[i] * io.b[i]) | 0;", "an integer product that can round in JavaScript (use Math.imul)"],
    ["io.a[i] = io.a[i] % io.b[i];", "integer % by anything but a non-zero constant other than -1"],
    ["io.a[i] = io.a[i] / 2;", 'division needs precision: "relaxed" (an exact kernel is integer and bit work)'],
    ["io.a[i] = Math.random() | 0;", "Math.random is not in the WGSL subset"],
    ["while (i > 0) {}", "WhileStatement is not in the WGSL subset"],
    ["io.a[io.b[i]] = 1;", "an index read from storage (a gather) is not affine in i"],
    ["io.b[i] = io.a[i * i];", "an index product of two variables is not affine"],
    ["io.a[i] = io.a[i + 1];", "the kernel writes 'a' and reads it at another index than i (another invocation may be writing it)"],
    ["if (io.a[i]) io.b[i] = 1;", "a number used as a condition (compare it explicitly)"],
  ])("%s", (body, message) => { expect(refusal(exact(body))).toBe(message); });

  test("a mixed signed and unsigned comparison", () => {
    expect(refusal(exact("io.a[i] = io.a[i] < io.b[i] ? 1 : 0;", "a: Int32Array; b: Uint32Array"))).toBe("a comparison of a signed and an unsigned integer");
  });
  test("a loop counter whose bound is not a constant cannot index", () => {
    expect(refusal(`kernel({ name: "k", scalars: { m: "i32" } }, (i: number, io: { a: Int32Array; b: Int32Array; m: number }) => { for (let k = 0; k < io.m; k++) io.b[i] = io.a[i + k]; });`))
      .toBe("the index uses the loop counter 'k', whose bound is not a constant");
  });
  test("a body named by a module-level function; anything else named is refused", () => {
    expect(one(`function f(i: number, io: { a: Int32Array }): void { io.a[i] = i; }\nkernel({ name: "k" }, f);`).accepted.map((k) => k.name)).toEqual(["k"]);
    expect(one(`const g = (i: number, io: { a: Int32Array }) => { io.a[i] = i; };\nkernel({ name: "k" }, g);`).accepted.map((k) => k.name)).toEqual(["k"]);
    expect(refusal(`let h = (i: number) => {};\nkernel({ name: "k" }, h);`)).toBe("'h' is not a module-level function (a function declaration or a const function literal)");
  });
  test("options must be literals, names unique", () => {
    expect(refusal(`const o = { name: "k" }; kernel(o, (i: number) => {});`)).toBe("the kernel's options must be an object literal");
    const a = one(`kernel({ name: "k" }, (i: number) => {}); kernel({ name: "k" }, (i: number) => {});`);
    expect(a.refused.map((r) => r.message)).toEqual(["a second kernel named 'k'"]);
  });
  test("an untyped bindings parameter, and a binding type WGSL has no storage for", () => {
    expect(refusal(`kernel({ name: "k" }, (i: number, io) => {});`)).toBe("the bindings parameter needs a type annotation (the GPU lane binds by it)");
    expect(refusal(`kernel({ name: "k" }, (i: number, io: { a: Uint8Array }) => {});`)).toBe("'a' is a Uint8Array; WGSL has no f64, 8-, 16- or 64-bit storage (use a 32-bit typed array)");
  });
  test("math=strict refuses relaxed kernels", () => {
    const a = analyzeKernels(program(`kernel({ name: "k", precision: "relaxed" }, (i: number, io: { x: Float32Array }) => { io.x[i] = io.x[i] * 2; });`), { strictMath: true });
    expect(a.refused.map((r) => r.message)).toEqual(["math=strict refuses relaxed kernels for the GPU lane"]);
  });
  test("refusals carry the position of the construct", () => {
    const a = one(`kernel({ name: "k" }, (i: number, io: { a: Int32Array }) => {\n  io.a[i] = Math.random() | 0;\n});`);
    expect(a.refused[0]).toMatchObject({ kernel: "k", file: "/p/main.ts", line: 3, column: 13 });
  });
  test("a program without the library has no kernels", () => {
    expect(analyzeKernels(new Map([["/p/main.ts", "export const kernel = (a: unknown, b: unknown) => 0; kernel({ name: 'k' }, 1);"]]))).toEqual({ accepted: [], refused: [] });
  });
});
