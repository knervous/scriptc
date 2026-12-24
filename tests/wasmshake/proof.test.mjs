// The proof that a split build is the module it was made from (vendor/wasmshake `verify-parts`): it accepts what `--split`
// writes, whatever was recorded, and refuses everything else.
//
//   [WASMSHAKE=<build of vendor/wasmshake>] node --test tests/wasmshake/proof.test.mjs   (after the compiler is built)
//
// It asks the checker scriptw ships (vendor/wasmshake/checker, through split-proof.ts); with WASMSHAKE, the native tool too,
// and both have to say the same. The gate proves a split of every module it builds when GATE_WASM_TOOL names the native
// tool (tests/wasmgc-browser/gate-check.mjs).
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, test } from "node:test";

const tool = process.env.WASMSHAKE && path.resolve(process.env.WASMSHAKE);
const WASM_OPT = path.join(import.meta.dirname, "../../vendor/binaryen-133/binaryen-version_133/wasm-opt.js");
const SOURCE = `
let calls = 0;
class Shape { constructor(readonly sides: number) {} area(k: number): number { calls++; return this.sides * k; } }
class Named extends Shape { constructor(sides: number, readonly name: string) { super(sides); } area(k: number): number { return super.area(k) + this.name.length; } }
function helper(words: string[]): string { return words.map((w) => w + calls).join("-"); }
function risky(n: number): number { try { if (n > 2) throw new RangeError("large"); return n; } catch (e) { return (e as Error).message.length; } finally { calls++; } }
async function later(n: number): Promise<number> { await Promise.resolve(); return risky(n) + new Named(n, "x").area(2); }
console.log(helper(["a", "b"]), new Shape(3).area(2), risky(1), risky(5));
later(4).then((v) => console.log(v, calls));
`;

describe("verify-parts", () => {
  let dir, whole, names, split, proveSplit;
  const ENGINE = { builtins: ["js-string"], importedStringConstants: "'" };
  const at = (...p) => path.join(dir, ...p);
  /** Whether the files are the original: what the shipped checker says, which the native tool has to say too. */
  const prove = async (files, original = whole) => {
    const [[, first], ...parts] = files, proof = await proveSplit(original, first, parts.map(([file, bytes]) => ({ file, bytes })));
    if (proof.reason !== undefined) assert.doesNotMatch(proof.reason, /^the checker stopped/);
    if (!tool) return proof;
    const to = fs.mkdtempSync(at("case-"));
    const paths = [["whole.wasm", original], ...files].map(([name, bytes]) => { fs.writeFileSync(path.join(to, name), bytes); return path.join(to, name); });
    const r = spawnSync(tool, ["verify-parts", ...paths], { encoding: "utf8" });
    fs.rmSync(to, { recursive: true, force: true });
    assert.equal(r.signal, null, "the tool must answer, not crash");
    assert.equal(r.status === 0, proof.proven, `${r.stdout}${r.stderr}${JSON.stringify(proof)}`);
    if (r.status === 1) assert.ok(r.stdout.includes(`: ${proof.reason}\n`), `${r.stdout}${proof.reason}`);
    return proof;
  };
  const files = ({ first, parts }) => [["first.wasm", first], ...parts.map((p) => [p.file, p.bytes])];
  const refused = (proof, why) => { assert.equal(proof.proven, false); assert.match(proof.reason, why); };

  before(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "split-proof-"));
    const { compile } = await import("../../packages/compiler/dist/index.js");
    const s = await import("../../packages/compiler/dist/backend/wasmgc/split.js");
    ({ proveSplit } = await import("../../packages/compiler/dist/backend/wasmgc/split-proof.js"));
    fs.writeFileSync(at("main.ts"), SOURCE);
    const r = await compile(at("main.ts"), { outDir: dir, outPath: at("main.wasm"), outputKind: "wasmgc", browser: true, dynModel: "native", optimization: "dev" });
    assert.ok(r.ok, JSON.stringify(r.diagnostics?.slice(0, 2)));
    // Without what nothing leads to, by Binaryen: the proof leaves such functions aside, so a changed byte in one is none it refuses.
    const cleaned = spawnSync(process.execPath, [WASM_OPT, at("main.wasm"), "-all", "--disable-compact-imports", "--dce", "--remove-unused-module-elements", "-g", "-o", at("live.wasm")], { encoding: "utf8" });
    assert.equal(cleaned.status, 0, cleaned.stderr);
    const binary = new Uint8Array(fs.readFileSync(at("live.wasm")));
    names = s.functionNames(binary); whole = s.withoutNames(binary);
    split = (keep, minParts = 1, tag = "part") => s.splitModule(whole, { schema: s.RAN_SCHEMA, functions: [...names.values()].filter(keep) }, { names, file: (k) => `${tag}${k}.wasm`, minParts });
  });
  after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const odd = (n) => n.length % 2 === 1;

  test("accepts every split, whatever was recorded", async () => {
    for (const [keep, parts] of [[() => false, 1], [odd, 1], [odd, 3], [(n) => !odd(n), 3]]) {
      const proof = await prove(files(split(keep, parts)));
      assert.equal(proof.proven, true, proof.reason);
      assert.equal(proof.unreached, 0);
    }
  });
  test("refuses parts in another order, a part missing, and a part of another split", async () => {
    const [first, a, b, ...rest] = files(split(odd, 3)), other = files(split((n) => !odd(n), 3));
    refused(await prove([first, b, a, ...rest]), /the split record calls part 0/);
    refused(await prove([first, a, b]), /the split record names 3 parts, not 2/);
    refused(await prove([first, other[1], b, ...rest]), /./);
  });
  test("refuses the split of another program", async () => {
    const changed = whole.slice(), needle = Buffer.from(whole).indexOf("large");
    assert.ok(needle > 0);
    changed[needle] = "L".charCodeAt(0);
    refused(await prove(files(split(odd, 2)), changed), /./);
  });
  test("refuses every changed byte the engine would accept", async () => {
    const good = files(split(odd, 2));
    let seed = 20261223, tried = 0;
    const random = (n) => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return Math.floor(seed / 2 ** 32 * n); };
    for (const [k, [name, bytes]] of good.entries()) {
      // The sections that decide what runs: imports, globals, exports, code. (A declarative element segment only lists.)
      const ranges = [];
      for (let p = 8; p < bytes.length;) { const id = bytes[p++]; let n = 0, s = 0, x; do { x = bytes[p++]; n += (x & 127) * 2 ** s; s += 7; } while (x & 128); if ([2, 6, 7, 10].includes(id)) ranges.push([p, p + n]); p += n; }
      for (const [from, to] of ranges) for (let found = 0, t = 0; found < 12 && t < 600; t++) {
        const m = bytes.slice(), i = from + random(to - from);
        m[i] ^= 1 << random(8);
        if (!WebAssembly.validate(m, ENGINE)) continue;
        found++; tried++;
        const proof = await prove(good.map((f, j) => (j === k ? [name, m] : f)));
        assert.equal(proof.proven, false, `${name}, byte ${i}: ${bytes[i]} -> ${m[i]} was accepted`);
      }
    }
    assert.ok(tried > 80, `only ${tried} valid mutants`);
  });
  test("refuses every changed bit of a part's own stubs", async () => {
    const good = files(split(odd, 2));
    let tried = 0, stubs = 0;
    for (const [k, [name, bytes]] of good.entries()) {
      if (k === 0) continue;
      // They are the last functions of the part's code.
      let from = 0, to = 0;
      for (let p = 8; p < bytes.length;) { const id = bytes[p++]; let n = 0, s = 0, x; do { x = bytes[p++]; n += (x & 127) * 2 ** s; s += 7; } while (x & 128); if (id === 10) { from = p; to = p + n; } p += n; }
      from = Math.max(from, to - 70); stubs++;
      for (let i = from; i < to; i++) for (let b = 0; b < 8; b++) {
        const m = bytes.slice();
        m[i] ^= 1 << b;
        if (!WebAssembly.validate(m, ENGINE)) continue;
        tried++;
        const proof = await prove(good.map((f, j) => (j === k ? [name, m] : f)));
        assert.equal(proof.proven, false, `${name}, byte ${i}: ${bytes[i]} -> ${m[i]} was accepted`);
      }
    }
    assert.ok(stubs === 2 && tried > 20, `only ${tried} valid mutants of ${stubs} parts`);
  });

  /** A module from text, with the split's own sections. */
  const module = (text, sections = {}) => {
    fs.writeFileSync(at("text.wat"), text);
    const r = spawnSync(process.execPath, [WASM_OPT, at("text.wat"), "-all", "--disable-compact-imports", "-o", at("text.wasm")], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    const custom = Object.entries(sections).map(([name, payload]) => { const body = Buffer.concat([Buffer.from([name.length]), Buffer.from(name), Buffer.from(payload)]); assert.ok(body.length < 16384); return Buffer.concat([Buffer.from([0, body.length & 127 | 128, body.length >> 7]), body]); });
    return Buffer.concat([fs.readFileSync(at("text.wasm")), ...custom]);
  };
  const nop = "(type $f (func))", imports = `(import "split" "load0" (func $load (type $f))) (import "split" "ready0" (global $ready (mut i32)))`, table = `(import "split" "cold" (table $cold 2 2 funcref))`;
  const stub = (slot) => `(if (i32.eqz (global.get $ready)) (then (call $load))) (return_call_indirect $cold (type $f) (i32.const ${slot}))`;
  const record = (schema) => ({ "scriptc.split": JSON.stringify({ schema, id: "id", parts: ["part0.wasm"], slots: 2, imports: [] }) });
  const part = (more, functions, slots) => module(`(module ${nop} ${more} ${table} (elem (table $cold) (i32.const 0) func ${slots}) ${functions})`, { "scriptc.split.part": "id 0" });
  const taken = `(func $taken (type $f) (nop)) (func $late (type $f) (drop (ref.func $taken)))`;

  test("two function objects for one function: refused if JavaScript can get them, else counted", async () => {
    for (const shows of [true, false]) {
      const give = `(func $give (export "give") ${shows ? "(result funcref) (ref.func $taken)" : "(drop (ref.func $taken))"})`;
      const whole = module(`(module ${nop} ${give} (func $taken (type $f) (nop)) (func $late (export "late") (type $f) (drop (ref.func $taken))))`);
      const first = module(`(module ${nop} ${imports} ${table} ${give} (func $taken (type $f) ${stub(0)}) (func $late (export "late") (type $f) ${stub(1)}))`, record("scriptw-split/2"));
      const proof = await prove([["first.wasm", first], ["part0.wasm", part("", taken, "$taken $late")]], whole);
      if (shows) refused(proof, /function 1 of the original would be two objects to JavaScript, which gets function references from the export "give"/);
      else { assert.equal(proof.proven, true, proof.reason); assert.equal(proof.twoReferences, 1); }
    }
  });
  test("a slot that holds a stub, and a part with loaders its host does not give it, are refused", async () => {
    const whole = module(`(module ${nop} (func $taken (export "taken") (type $f) (nop)) (func $late (export "late") (type $f) (call $taken)))`);
    const first = (schema) => module(`(module ${nop} ${imports} ${table} (func $taken (export "taken") (type $f) ${stub(0)}) (func $late (export "late") (type $f) ${stub(1)}))`, record(schema));
    const round = part(imports, `(func $taken (type $f) ${stub(0)}) (func $late (type $f) (call $taken))`, "$taken $late");
    refused(await prove([["first.wasm", first("scriptw-split/3")], ["part0.wasm", round]], whole), /slot 0 is filled with a stub/);
    refused(await prove([["first.wasm", first("scriptw-split/2")], ["part0.wasm", round]], whole), /part 0 imports split\.load0, which the split does not have for it/);
    refused(await prove([["first.wasm", first("scriptw-split/9")], ["part0.wasm", round]], whole), /the split record is "scriptw-split\/9"/);
    const fine = part("", `(func $taken (type $f) (nop)) (func $late (type $f) (call $taken))`, "$taken $late");
    assert.equal((await prove([["first.wasm", first("scriptw-split/2")], ["part0.wasm", fine]], whole)).proven, true);
  });
});
