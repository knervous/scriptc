/* Interfaces whose fields and methods take and return each other, compiled with the WasmGC production recipe.
 *
 * The interface-arms scan (interfaceClassArms) asks every expression for its record shape, `xs.find` read before its
 * call among them. A function type has none, and the scan no longer maps it: mapping Array's generic overloads as
 * values (find, filter, every) erases them, and the erasure's overload join (joinOverloadTypes) asks the
 * checked-dynamic domain about the element type.
 *
 * Ordinary lowering asks the same when a program holds a generic overloaded method as a value (`lookup.first` below).
 * The legacy walk of that domain forgot every success at each failure, which made the question exponential in such a
 * graph: eight interfaces took over 100 s through the scan, and did not finish in six minutes through the held method.
 * The WasmGC emitter's walk (DynDomainSession, ir.ts) forgets only what leaned on the failure. */
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { compile } from "../src/index.js";

/** `count` interfaces whose fields and methods name each other, an array of the first, and a class arm for it. */
function interfaces(count: number): string {
  const at = (i: number): string => `Node${(i + count) % count}`;
  let source = "";
  for (let i = 0; i < count; i++) {
    source += `export interface Node${i} {
  id: number;
  parent: ${at(i - 1)} | null;
  link(next: ${at(i + 1)}): ${at(i + 2)};
  pair(x: ${at(i + 3)}, y: ${at(i + 2)}): ${at(i + 1)} | null;
  visit(cb: (node: ${at(i + 2)}) => ${at(i + 1)} | undefined): void;
  each(cb: (node: ${at(i + 3)}, at: ${at(i + 1)}) => void): ${at(i + 3)};
  children: ${at(i + 1)}[];
}
`;
  }
  return `${source}
class Leaf implements Node0 {
  id = 1;
  parent: ${at(-1)} | null = null;
  children: Node1[] = [];
  link(next: Node1): Node2 { return next.link(next.children[0]!) as unknown as Node2; }
  pair(x: Node3, y: Node2): Node1 | null { void x; void y; return null; }
  visit(cb: (node: Node2) => Node1 | undefined): void { void cb; }
  each(cb: (node: Node3, at: Node1) => void): Node3 { void cb; return this as unknown as Node3; }
}
const xs: Node0[] = [new Leaf()];
`;
}

/** The array read through find, filter and every: the scan meets the method values. */
const throughArrayMethods = `
const found = xs.find((x) => x.id === 1);
const kept = xs.filter((x) => x.id > 0);
const all = xs.every((x) => x.id > 0);
console.log(found?.id ?? -1, kept.length, all);
`;

/** A generic overloaded method held as a value: ordinary lowering maps its type (erasedOverloadMemberType). */
const throughHeldOverloads = `
interface Lookup {
  first<S extends Node0>(test: (node: Node0) => node is S): S | undefined;
  first(test: (node: Node0) => boolean): Node0 | undefined;
}
const lookup: Lookup = { first: (test: (node: Node0) => boolean) => xs.find(test) };
const hold = lookup.first;
console.log(lookup.first((x) => x.id === 1)?.id ?? -1, typeof hold);
`;

/** Compiles `source` and answers its seconds and diagnostic codes. */
async function compileTimed(source: string): Promise<{ seconds: number; ok: boolean; codes: string[]; text: string }> {
  const dir = await mkdtemp(join(tmpdir(), "scriptc-ica-function-types-"));
  try {
    const entry = join(dir, "main.ts");
    await writeFile(entry, source);
    const start = performance.now();
    const result = await compile(entry, {
      outDir: dir, outPath: join(dir, "main.wasm"), outputKind: "wasmgc", browser: true, dynModel: "native",
      interfaceClassArms: true, conditions: ["wasmgc"],
    });
    const seconds = (performance.now() - start) / 1000;
    const diagnostics = result.ok ? [] : result.diagnostics;
    return { seconds, ok: result.ok, codes: diagnostics.map((d) => d.code), text: diagnostics.map((d) => `${d.code} ${d.message}`).join("\n") };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function compileSeconds(source: string): Promise<number> {
  const { seconds, ok, text } = await compileTimed(source);
  expect(ok, text).toBe(true);
  return seconds;
}

test("the interface-arms scan does not map method values read from arrays of recursive interfaces", async () => {
  // About 1.3 s with the scan's rule; over 100 s without it.
  expect(await compileSeconds(interfaces(8) + throughArrayMethods)).toBeLessThan(30);
}, 180_000);

test("a generic overloaded method held as a value over recursive interfaces maps in seconds", async () => {
  // About 1 s with the session walk; the legacy walk (SCRIPTC_DYN_DOMAIN=legacy) did not finish in six minutes.
  expect(await compileSeconds(interfaces(8) + throughHeldOverloads)).toBeLessThan(30);
}, 180_000);

// Four and five such interfaces: the held method's overloads do not join (SC2005, as with six), and the conversions the
// lowering then plans for `lookup` went round the interfaces without end, one pair leaning on the next, before planning
// remembered what leaned on a pair in progress (coercions/state.ts). With five, a member read's array conversion
// (`next.children`) was planned with one pair in progress and refused when its helper planned the element retag again:
// an internal error (SC9001) until the conversion learned to answer as one with no plan (PlannedLiftRefused). The answer
// is the refusal alone, in seconds.
for (const count of [4, 5]) {
  test(`${count} interfaces through a held generic overloaded method: the refusal alone, in seconds`, async () => {
    const { seconds, codes, text } = await compileTimed(interfaces(count) + throughHeldOverloads);
    expect(codes, text).toEqual(["SC2005"]);
    expect(seconds).toBeLessThan(30);
  }, 180_000);
}
