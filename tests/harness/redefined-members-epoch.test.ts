// The redefined-members guard's epoch (frontend/lowering/redefined-members.ts, the runtime's scr_dyn_prototype_epoch): a
// change to one marked prototype member costs every other guarded member one question of its view, not every call, so
// one class's redefinition (dnd-kit's decorators redefine members as the app starts) leaves the other classes on their
// own path. Counted by the runtime: SCRIPTC_GUARD_STATS=1 prints the questions at exit. And the compile notes for the
// members the guard cannot cover, which keep their compiled body after a redefinition.
//
// The executable links the generic host's archive: SCRIPTC_HOST_LIB (with SCRIPTC_HOST_LINK_ARGS) or a host pack
// (SCRIPTW_HOST_PACK). Without one, that test is skipped; the notes need no host.
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { compile } from "@scriptc/compiler";

const flag = "SCRIPTC_EXPERIMENT_LLVM_NATIVE_ANY";
const before = process.env[flag];
beforeAll(() => { process.env[flag] = "1"; });
afterAll(() => { if (before === undefined) delete process.env[flag]; else process.env[flag] = before; });

const host = Boolean(process.env["SCRIPTC_HOST_LIB"] || process.env["SCRIPTW_HOST_PACK"]);
const untyped = { backend: "llvm", browser: true, dynModel: "native", projectLib: true, experimentalTsNativeAny: true } as const;

test.skipIf(!host)("one class's redefinition leaves another class's members on their own path", async () => {
  const entry = join(import.meta.dirname, "../untyped-js/cases/redefined-one-class.js");
  const dir = mkdtempSync(join(tmpdir(), "redefined-members-epoch-"));
  const r = await compile(entry, { ...untyped, outputKind: "exe", nodeHost: true, nodeBuiltins: "native", npmStatic: "auto", outDir: dir, outPath: join(dir, "main") });
  if (!r.ok) throw new Error(r.diagnostics.map((d) => `${d.code} ${d.message}`).join("\n"));
  const native = spawnSync(r.binaryPath!, [], { encoding: "utf8", timeout: 60_000, env: { ...process.env, SCRIPTC_GUARD_STATS: "1", SCRIPTC_HOST_BACKGROUND: "1" } });
  const node = spawnSync(process.execPath, [entry], { encoding: "utf8", timeout: 60_000 });
  expect(native.stdout).toBe(node.stdout);
  // 4000 calls of Gauge's members follow Meter's redefinition. Each guarded member asks once per change (two changes), and
  // the replaced members (one call before the second change, three after it) ask on each call: 4 + 4 here, where one
  // program-wide flag asked on every call after the first change (over 4000).
  const asks = Number(/guard: (\d+) asks/.exec(native.stderr)?.[1]);
  expect(asks).toBeGreaterThan(0);
  expect(asks).toBeLessThan(20);
}, 600_000);

test("each member the guard cannot cover gets a compile note; rest parameters, async and inherited members are covered", async () => {
  const dir = mkdtempSync(join(tmpdir(), "redefined-members-notes-"));
  writeFileSync(join(dir, "main.js"), `class Base {
  constructor(n) { this.n = n; }
  plain() { return this.n; }
  rest(first, ...more) { return first + more.length; }
  async later() { return this.n; }
  *each() { yield this.n; }
  counted() { return arguments.length + this.n; }
}
class Derived extends Base {
  own() { return 2; }
}
class Leaf extends Derived {
  plain() { return 3; }
}
console.log(Object.getOwnPropertyNames(Base.prototype).join(","), Object.getOwnPropertyNames(Leaf.prototype).join(","));
const target = [Base.prototype][0];
Object.defineProperty(target, "plain", { value: function () { return 5; } });
const d = new Derived(1), l = new Leaf(2);
console.log(d.plain(), d.rest(1, 2), d.counted(1), [...d.each()].length, l.plain(), l.own());
d.later().then((v) => console.log(v));
`);
  const r = await compile(join(dir, "main.js"), { ...untyped, outputKind: "llvm", outDir: dir, outPath: join(dir, "main.ll") });
  if (!r.ok) throw new Error(r.diagnostics.map((d) => `${d.code} ${d.message}`).join("\n"));
  // Each note names the member, where its class is, and why.
  const notes = (r.notes ?? []).map((note) => /^(.+?) \(class at main\.js:(\d+)\) ([^,]+),/.exec(note)?.slice(1).join(" ") ?? note).sort();
  // Derived's and Leaf's views are built too, and they inherit members of Base the guard covers: the guard asks their views
  // (tests/untyped-js/cases/redefined-inherited.js), so they get no note.
  expect(notes).toEqual(["Base.prototype.counted 1 reads `arguments`", "Base.prototype.each 1 is a generator"]);
}, 600_000);
