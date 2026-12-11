// Which programs guard their classes' members against redefinition (frontend/lowering/redefined-members.ts): a program
// that builds a class's complete prototype view and defines properties on an untyped value that may be such a view. A
// definition whose target cannot be one does not count: the strings array of a tagged template (the compiler's own,
// whose `raw` it defines), or a literal the definition builds itself. In a large program those definitions alone made
// every class with a prototype view guard each member's entry. Compiled as the untyped-js cases are (JavaScript, native
// any, LLVM IR: no host needed).
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { compile } from "@scriptc/compiler";
import type { IrModule } from "../../packages/compiler/src/ir/ir.js";

const flag = "SCRIPTC_EXPERIMENT_LLVM_NATIVE_ANY";
const before = process.env[flag];
beforeAll(() => { process.env[flag] = "1"; });
afterAll(() => { if (before === undefined) delete process.env[flag]; else process.env[flag] = before; });

const view = `class Meter {
  constructor() { this.n = 1; }
  get current() { return this.n; }
  twice() { return this.n * 2; }
}
const proto = Meter.prototype;
console.log(Object.getOwnPropertyNames(proto).join(","));
`;

/** Whether the program's members are guarded: the guard's one-shot bypass is a module variable of the lowered program. */
async function guarded(source: string): Promise<boolean> {
  const dir = mkdtempSync(join(tmpdir(), "redefined-members-census-"));
  writeFileSync(join(dir, "main.js"), source);
  let lowered: IrModule | null = null;
  const r = await compile(join(dir, "main.js"), {
    outDir: dir, outPath: join(dir, "main.ll"), outputKind: "llvm", backend: "llvm", browser: true, dynModel: "native",
    projectLib: true, experimentalTsNativeAny: true, onLowered: (mod) => { lowered = mod; },
  });
  if (!r.ok) throw new Error(r.diagnostics.map((d) => `${d.code} ${d.message}`).join("\n"));
  return (lowered as IrModule | null)?.globals.some((global) => global.id === "%g.%prototype.member.bypass") ?? false;
}

/** The LLVM IR of `source`, compiled as guarded() compiles it. */
async function llvmOf(source: string): Promise<string> {
  const dir = mkdtempSync(join(tmpdir(), "redefined-members-census-"));
  writeFileSync(join(dir, "main.js"), source);
  const r = await compile(join(dir, "main.js"), {
    outDir: dir, outPath: join(dir, "main.ll"), outputKind: "llvm", backend: "llvm", browser: true, dynModel: "native",
    projectLib: true, experimentalTsNativeAny: true,
  });
  if (!r.ok) throw new Error(r.diagnostics.map((d) => `${d.code} ${d.message}`).join("\n"));
  return readFileSync(join(dir, "main.ll"), "utf8");
}

test("definitions on objects that cannot be a prototype view leave the members unguarded", async () => {
  expect(await guarded(`${view}
function tag(strings, ...values) { return strings.raw[0] + values.length; }
console.log(tag\`a\${1}b\`);
const made = Object.defineProperty({}, "x", { value: 1 });
console.log(made.x);
`)).toBe(false);
}, 600_000);

test("a definition on an untyped value guards the members", async () => {
  expect(await guarded(`${view}
const target = [proto][0];
Object.defineProperty(target, "twice", { value: function () { return 5; } });
console.log(new Meter().twice());
`)).toBe(true);
}, 600_000);

test("a guarded member keeps no stack check of its own: its slow function, on every cycle the guard adds, takes it", async () => {
  // A member that calls nothing lies on no cycle but the guard's (the member, its slow function, the member again), as long
  // as the guard's epoch read counts as a call that runs no program code (backend/may-throw.ts boundedNode).
  const text = await llvmOf(`class Gauge {
  two() { return 2; }
  label() { return "gauge"; }
}
const proto = Gauge.prototype;
console.log(Object.getOwnPropertyNames(proto).join(","));
const target = [proto][0];
Object.defineProperty(target, "label", { value: function () { return "redefined"; } });
const gauges = [new Gauge(), new Gauge()];
let sum = 0;
for (const g of gauges) sum += g.two();
console.log(sum, gauges[0].label());
`);
  // Each function's body by the name its define line ends with.
  const bodies = new Map<string, string>();
  for (const block of text.split("\ndefine ").slice(1)) {
    const name = /\{ ; (\S+)/.exec(block.slice(0, block.indexOf("\n")))?.[1];
    if (name) bodies.set(name, block.slice(0, block.indexOf("\n}")));
  }
  const checks = (name: string): boolean => /@scr_stack_overflow\b|stack\.over/.test(bodies.get(name) ?? "");
  expect(bodies.has("%Gauge.two") && bodies.has("%redefined.slow.Gauge.two")).toBe(true);
  expect({ member: checks("%Gauge.two"), slow: checks("%redefined.slow.Gauge.two") }).toEqual({ member: false, slow: true });
}, 600_000);
