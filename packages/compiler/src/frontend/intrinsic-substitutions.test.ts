import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, test } from "vitest";
import { bodyHashOf, planSubstitutions, setIntrinsicSubstitutions, substituteSource, versionSatisfies, type IntrinsicsManifest } from "./intrinsic-substitutions.js";

// A package of my own: a column-major 4x4 product into a buffer at offsets, and a class method over plain arrays.
const LIB = `// products
export function mulInto(out, o, x, xo, y, yo) {
  const x0 = x[xo], x1 = x[xo + 1], x2 = x[xo + 2], x3 = x[xo + 3];
  const x4 = x[xo + 4], x5 = x[xo + 5], x6 = x[xo + 6], x7 = x[xo + 7];
  const x8 = x[xo + 8], x9 = x[xo + 9], x10 = x[xo + 10], x11 = x[xo + 11];
  const x12 = x[xo + 12], x13 = x[xo + 13], x14 = x[xo + 14], x15 = x[xo + 15];
  for (let c = 0; c < 16; c += 4) {
    const y0 = y[yo + c], y1 = y[yo + c + 1], y2 = y[yo + c + 2], y3 = y[yo + c + 3];
    out[o + c] = x0 * y0 + x4 * y1 + x8 * y2 + x12 * y3;
    out[o + c + 1] = x1 * y0 + x5 * y1 + x9 * y2 + x13 * y3;
    out[o + c + 2] = x2 * y0 + x6 * y1 + x10 * y2 + x14 * y3;
    out[o + c + 3] = x3 * y0 + x7 * y1 + x11 * y2 + x15 * y3;
  }
}
export function upload(sink, data, count, scale = 2) {
  for (let i = 0; i < count; i++) data[i] = data[i] * scale;
  sink.queue.writeBuffer(sink, 0, data.buffer, data.byteOffset, count * 4);
  return count;
}
export class Box {
  constructor() { this.v = [0, 0, 0]; }
  scaleBy(s) { const v = this.v; v[0] *= s; v[1] *= s; v[2] *= s; return this; }
}
`;
const OTHER = "export const unrelated = 1;\n";

const dir = realpathSync(mkdtempSync(join(tmpdir(), "subst-")));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const pkg = join(dir, "node_modules/tiny-mat");
mkdirSync(pkg, { recursive: true });
writeFileSync(join(pkg, "package.json"), JSON.stringify({ name: "tiny-mat", version: "1.4.2", type: "module", main: "index.js" }));
writeFileSync(join(pkg, "index.js"), LIB);
writeFileSync(join(pkg, "other.js"), OTHER);
writeFileSync(join(dir, "package.json"), JSON.stringify({ type: "module" }));
writeFileSync(join(dir, "main.ts"), "import { mulInto } from \"tiny-mat\";\nconsole.log(typeof mulInto);\n");
// Replacements: the repository's exact kernel, a reassociated sum, and a kernel that reads `b` lazily (wrong when the
// destination is `b`).
writeFileSync(join(dir, "reassociated.mjs"), `export function mul(out, o, x, xo, y, yo) {
  const t = new Float64Array(16);
  for (let c = 0; c < 16; c += 4) for (let r = 0; r < 4; r++)
    t[c + r] = x[xo + r] * y[yo + c] + (x[xo + 4 + r] * y[yo + c + 1] + (x[xo + 8 + r] * y[yo + c + 2] + x[xo + 12 + r] * y[yo + c + 3]));
  for (let k = 0; k < 16; k++) out[o + k] = t[k];
}\n`);
writeFileSync(join(dir, "lazy.mjs"), `export function mul(out, o, x, xo, y, yo) {
  const a = []; for (let k = 0; k < 16; k++) a.push(x[xo + k]);
  for (let c = 0; c < 16; c += 4) for (let r = 0; r < 4; r++)
    out[o + c + r] = a[r] * y[yo + c] + a[4 + r] * y[yo + c + 1] + a[8 + r] * y[yo + c + 2] + a[12 + r] * y[yo + c + 3];
}\n`);
// upload: a parameter with a default, and a call into an object the check records.
writeFileSync(join(dir, "upload.mjs"), "export function upload(sink, data, count, scale = 2) { for (let i = 0; i < count; i++) data[i] *= scale; sink.queue.writeBuffer(sink, 0, data.buffer, data.byteOffset, count * 4); return count; }\n");
writeFileSync(join(dir, "upload-skips.mjs"), "export function upload(sink, data, count, scale = 2) { for (let i = 0; i < count; i++) data[i] *= scale; return count; }\n");
writeFileSync(join(dir, "upload-late.mjs"), "export function upload(sink, data, count, scale = 2) { sink.queue.writeBuffer(sink, 0, data.buffer, data.byteOffset, count * 4); for (let i = 0; i < count; i++) data[i] *= scale; return count; }\n");
writeFileSync(join(dir, "box.mjs"), "export function scaleBy(self, s) { const v = self.v; v[0] *= s; v[1] *= s; v[2] *= s; return self; }\n");
writeFileSync(join(dir, "box-wrong.mjs"), "export function scaleBy(self, s) { const v = self.v; v[0] *= s; v[1] *= s; v[2] *= s; return v; }\n");

const hash = bodyHashOf(join(pkg, "index.js"), LIB, "mulInto")!;
const cases = [
  { args: ["f32|f64[48]", "int:0,16,32", "f32|f64[48]", "int:0,16,32", "f32|f64[48]", "int:0,16,32"] },
  { args: ["f64[48]", "int:0,16", "f64[48]", "int:0,16", "=0", "int:0,4,16"] },
];
const entry = (over: Record<string, unknown> = {}) => ({ package: "tiny-mat", version: "^1.4.0", module: "index.js", export: "mulInto",
  with: "scriptw/math3d#mat4MulInto", body: hash, check: { cases, rounds: 24 }, ...over });
const plan = (m: IntrinsicsManifest, compiled = ["tiny-mat"]) => planSubstitutions(m, join(dir, "main.ts"), compiled);

describe("body hash", () => {
  test("ignores whitespace and comments, sees operators and names", () => {
    const spaced = LIB.replace("out[o + c] = x0 * y0", "out[o+c]   =  x0*y0 /* same */");
    expect(bodyHashOf("a.js", spaced, "mulInto")).toBe(hash);
    expect(bodyHashOf("a.js", LIB.replace("x12 * y3;\n    out[o + c + 1]", "x12 / y3;\n    out[o + c + 1]"), "mulInto")).not.toBe(hash);
    expect(bodyHashOf("a.js", LIB.replace(/x15/g, "x16"), "mulInto")).not.toBe(hash);
    expect(bodyHashOf("a.js", LIB, "Box.prototype.scaleBy")).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(bodyHashOf("a.js", LIB, "missing")).toBeNull();
  });
});

describe("version ranges", () => {
  test.each([
    ["1.42.0", "~1.42.0", true], ["1.42.7", "~1.42.0", true], ["1.43.0", "~1.42.0", false], ["1.43.0", "^1.42.0", true],
    ["2.0.0", "^1.42.0", false], ["0.187.0", "~0.187.0", true], ["0.188.0", "^0.187.0", false], ["0.187.3", "^0.187.0", true],
    ["1.42.0", "1.42.0", true], ["1.42.1", "1.42.0", false], ["1.5.0", ">=1.4.0 <2", true], ["2.1.0", ">=1.4.0 <2", false],
    ["3.0.0", "1.x || 3.x", true], ["1.0.0-beta.1", "^1.0.0", false],
  ])("%s in %s: %s", (v, r, want) => expect(versionSatisfies(v, r)).toBe(want));
});

describe("the rewrite", () => {
  test("replaces the body in place and appends the import", async () => {
    const p = await plan({ substitutions: [entry()] });
    expect(p.errors).toEqual([]);
    setIntrinsicSubstitutions(p.active);
    try {
      const out = substituteSource(join(pkg, "index.js"), LIB);
      const start = LIB.indexOf("{\n  const x0"), boxAt = LIB.indexOf("export class Box");
      expect(out.slice(0, start)).toBe(LIB.slice(0, start));
      expect(out.slice(start).startsWith("{ return __scriptw_subst_0(out, o, x, xo, y, yo); }")).toBe(true);
      expect(out.slice(boxAt, LIB.length)).toBe(LIB.slice(boxAt)); // offsets after the function are kept
      expect(out.split("\n").length).toBeGreaterThan(LIB.split("\n").length - 1);
      expect(out.slice(LIB.length)).toMatch(/^import \{ mat4MulInto as __scriptw_subst_0 \} from "\.[^"]*math3d\.ts";\n$/);
      expect(substituteSource(join(pkg, "other.js"), OTHER)).toBe(OTHER);
    } finally { setIntrinsicSubstitutions([]); }
  });
});

describe("a class left out", () => {
  const leave = (over: object = {}) => ({ leaveOut: [{ package: "tiny-mat", version: "^1.4.0", module: "index.js", class: "Box", ...over }] });
  test("throws where it is constructed, and the lines stay", async () => {
    const p = await plan(leave());
    expect(p.errors).toEqual([]);
    setIntrinsicSubstitutions(p.active, p.leftOut);
    try {
      const out = substituteSource(join(pkg, "index.js"), LIB);
      expect(out).toContain('export class Box { constructor() { throw new Error("Box is left out of this build"); }');
      expect(out).not.toContain("scaleBy");
      expect(out.split("\n").length).toBe(LIB.split("\n").length);
      expect(out.slice(0, LIB.indexOf("export class Box"))).toBe(LIB.slice(0, LIB.indexOf("export class Box")));
    } finally { setIntrinsicSubstitutions([]); }
  });
  test("another version keeps it with a warning; a name the module lacks refuses", async () => {
    const other = await plan(leave({ version: "2.x" }));
    expect([other.leftOut.length, other.errors.length, other.warnings[0]]).toEqual([0, 0, expect.stringContaining("the class stays")]);
    expect((await plan(leave({ class: "Crate" }))).errors[0]!.message).toContain("declares no class Crate");
  });
});

describe("the plan", () => {
  test("an exact kernel passes on both of its paths", async () => {
    const p = await plan({ substitutions: [entry()] });
    expect(p.errors).toEqual([]);
    expect(p.active).toHaveLength(1);
    // Two cases, 24 rounds each, on the scalar and the SIMD fallback path.
    expect(p.active[0]!.checked).toBe(96);
  });
  test("a reassociated sum is refused", async () => {
    const p = await plan({ substitutions: [entry({ with: "./reassociated.mjs#mul" })] });
    expect(p.active).toEqual([]);
    expect(p.errors[0]?.message).toMatch(/differs from the original \(case 0, round \d+\): argument 0\[\d+\]: original/);
  });
  test("a kernel that is wrong only when the destination is an input is refused on that case", async () => {
    const p = await plan({ substitutions: [entry({ with: "./lazy.mjs#mul" })] });
    expect(p.errors[0]?.message).toMatch(/differs from the original \(case 1,/);
  });
  test("a method takes its receiver first, and its result must be the same object", async () => {
    const boxHash = bodyHashOf("a.js", LIB, "Box.prototype.scaleBy")!;
    const box = { export: undefined, member: "Box.prototype.scaleBy", body: boxHash, check: { cases: [{ this: { v: "arr[3]" }, args: ["num"] }], rounds: 16 } };
    const ok = await plan({ substitutions: [entry({ ...box, with: "./box.mjs#scaleBy" })] });
    expect(ok.errors).toEqual([]);
    expect(ok.active[0]?.method).toBe(true);
    const bad = await plan({ substitutions: [entry({ ...box, with: "./box-wrong.mjs#scaleBy" })] });
    expect(bad.errors[0]?.message).toMatch(/the result/);
  });
  test("a changed function, another version or a package not compiled in leaves the function, with a warning", async () => {
    const changed = await plan({ substitutions: [entry({ body: `sha256:${"0".repeat(64)}` })] });
    expect(changed.active).toEqual([]);
    expect(changed.warnings[0]).toMatch(/changed the function \(body sha256:[0-9a-f]{64}/);
    const version = await plan({ substitutions: [entry({ version: "~1.3.0" })] });
    expect(version.warnings[0]).toMatch(/installed version 1\.4\.2 is outside ~1\.3\.0/);
    const notCompiled = await plan({ substitutions: [entry()] }, []);
    expect(notCompiled.warnings[0]).toMatch(/not compiled into the module/);
    const unpinned = await plan({ substitutions: [entry({ body: undefined })] });
    expect(unpinned.warnings[0]).toContain(`"body": "${hash}"`);
  });
  test("a parameter with a default substitutes, and recorded calls must match, bytes as they were at the call", async () => {
    const uploadHash = bodyHashOf("a.js", LIB, "upload")!;
    const up = (w: string) => entry({ export: "upload", body: uploadHash, with: w, check: { rounds: 16, cases: [
      { args: [{ queue: { writeBuffer: "record" } }, "f32[8]", "int:0,3,8", "num"] },
      { args: [{ queue: { writeBuffer: "record" } }, "f32[8]", "int:5", "undefined"] }] } });
    const ok = await plan({ substitutions: [up("./upload.mjs#upload")] });
    expect(ok.errors).toEqual([]);
    // Two cases, 16 rounds each, on the scalar and the SIMD fallback path (the check runs both whenever the
    // compiler's simd library is loadable).
    expect(ok.active[0]!.checked).toBe(64);
    setIntrinsicSubstitutions(ok.active);
    try {
      // The parameter list, default included, is kept; the body forwards the parameters.
      expect(substituteSource(join(pkg, "index.js"), LIB)).toContain("export function upload(sink, data, count, scale = 2) { return __scriptw_subst_0(sink, data, count, scale); }");
    } finally { setIntrinsicSubstitutions([]); }
    const skips = await plan({ substitutions: [up("./upload-skips.mjs#upload")] });
    expect(skips.errors[0]?.message).toMatch(/argument 0\[queue\]\[writeBuffer\]: called 1 times by the original, 0 by the substitute/);
    const late = await plan({ substitutions: [up("./upload-late.mjs#upload")] });
    expect(late.errors[0]?.message).toMatch(/argument 0\[queue\]\[writeBuffer\] call 0\[2\]\[\d+\]: original/);
  });
  test("malformed entries are refused", async () => {
    const p = await plan({ substitutions: [entry({ module: "missing.js" }), entry({ export: "nope" }), entry({ precision: "relaxed-f32" }), entry({ check: undefined })] });
    expect(p.errors.map(e => e.message)).toEqual([
      expect.stringMatching(/missing\.js does not exist/), expect.stringMatching(/no top-level function nope/),
      expect.stringMatching(/states its bound in ulps/), expect.stringMatching(/needs check\.cases/)]);
  });
});
