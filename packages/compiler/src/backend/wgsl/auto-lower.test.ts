// The IR lowering of accepted loops (auto-lower.ts) on small untyped libraries written for these tests: the site it
// lowers (a loop whose output the next statement uploads and no CPU code reads), the kernel it generates, the call that
// replaces the site, and one refusal per condition.
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { compile, deserializeModule } from "../../index.js";
import type { IrModule } from "../../ir/ir.js";
import { lowerAutoKernels } from "./auto-lower.js";

async function lower(js: string) {
  const dir = await mkdtemp(join(tmpdir(), "scriptw-auto-lower-"));
  try {
    const names = [...js.matchAll(/export (?:async )?function (\w+)/g)].map((m) => m[1]).join(", ");
    await writeFile(join(dir, "main.ts"), `import { ${names} } from "./lib.js";\nconsole.log(${names});`);
    await writeFile(join(dir, "lib.js"), js);
    const outPath = join(dir, "main.ir.json");
    const r = await compile(join(dir, "main.ts"), { outDir: dir, outPath, outputKind: "ir", browser: true, dynModel: "native" });
    if (!r.ok) throw new Error(r.diagnostics.map((d) => d.message).join("\n"));
    const mod: IrModule = deserializeModule(await readFile(outPath, "utf8"));
    return lowerAutoKernels(mod, {}, 500);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

const CLOUD = `
var F32 = Float32Array;
export function create(n) { return { count: n, positions: new Float64Array(n * 3), colors: new F32(n * 4), staging: new F32(n * 8) }; }
export function upload(device, cloud, buffer, ox, oy, oz) {
  const n = cloud.count, src = cloud.positions, col = cloud.colors, out = cloud.staging;
  for (let i = 0; i < n; i++) {
    const b = i * 8, a = i * 3;
    out[b] = src[a] - ox;
    out[b + 1] = src[a + 1] - oy;
    out[b + 2] = src[a + 2] - oz;
    out[b + 3] = 1;
    for (let k = 0; k < 4; k++) out[b + 4 + k] = col[i * 4 + k];
  }
  device.queue.writeBuffer(buffer, 0, out.buffer, out.byteOffset, n * 32);
}
`;
const notes = (l: Awaited<ReturnType<typeof lower>>) => l.notes.map((n) => n.lowered ? `lowered ${n.name}` : `not lowered: ${n.reason}`);

describe("auto kernels: the IR lowering", () => {
  test("an upload loop over untyped arrays: the kernel, its bindings and guards, and the call that replaces the site", async () => {
    const l = await lower(CLOUD);
    expect(notes(l)).toEqual([`lowered ${l.kernels[0]!.name}`]);
    const k = l.kernels[0]!;
    expect(k).toMatchObject({ function: "upload", mode: "upload", precision: "relaxed", start: 0, step: 1, output: { array: "out", elementsPerIteration: 8 } });
    expect(k.scalars.map((x) => x.name)).toEqual(["ox", "oy", "oz"]);
    expect(k.arrays.map((a) => [a.name, a.ctor, a.access, a.bindingLo !== undefined])).toEqual([
      ["out", "Float32Array", "read_write", false], ["src", "Float64Array", "read", true], ["col", "Float32Array", "read", false]]);
    expect(k.guards).toContain("'n' is an int32 number");
    // Copies are word for word; the re-base is the f32 pair difference.
    expect(l.wgsl).toContain(`fn ${k.name}(@builtin(global_invocation_id) gid: vec3<u32>, @builtin(local_invocation_index) lid: u32, @builtin(workgroup_id) wid: vec3<u32>) {`);
    expect(l.wgsl).toMatch(/auto_\d+_a_out_0\[u32\(\(\(l_b_0 \+ 4i\) \+ k_k_0\)\)\] = auto_\d+_a_col_0\[u32\(\(\(i \* 4i\) \+ k_k_0\)\)\];/);
    expect(l.wgsl).toContain("bitcast<u32>(f32(1i))");
    expect(l.wgsl).toMatch(/\(\(vec2<f32>\(auto_\d+_a_src_0_hi\[u32\(l_a_0\)\], auto_\d+_a_src_0_lo\[u32\(l_a_0\)\]\)\.x - vec2<f32>\(P_auto_\d+\.s0_hi, P_auto_\d+\.s0_lo\)\.x\) \+/);
    // The site: if (!autoUpload.<site>(...)) { loop; upload; autoVerify.<site>(out) }.
    const text = JSON.stringify(l.module.functions.find((f) => f.name.includes("upload"))!.body);
    expect(text).toContain(`"value":"autoUpload.${k.site}"`);
    expect(text).toContain(`"value":"autoVerify.${k.site}"`);
  });

  const refusals: [string, string, (s: string) => string][] = [
    ["no upload after the loop", "the loop is not followed by an upload of its output", (s) => s.replace("  device.queue.writeBuffer(buffer, 0, out.buffer, out.byteOffset, n * 32);\n", "")],
    ["an output the CPU reads", "the output 'staging' is not scratch", (s) => `${s}\nexport function peek(cloud) { const o = cloud.staging; return o[0]; }\n`],
    ["an output read other than into a local", "the output 'staging' is not scratch", (s) => `${s}\nexport function peek(cloud) { return cloud.staging; }\n`],
    ["a record not written whole", "does not write every element of its output's records", (s) => s.replace("    out[b + 3] = 1;\n", "")],
    ["an upload elsewhere with no loop before it", "is uploaded without a loop writing it right before", (s) => `${s}\nexport function again(device, cloud, buffer) { const o = cloud.staging; device.queue.writeBuffer(buffer, 0, o.buffer, o.byteOffset, 32); }\n`],
  ];
  for (const [name, reason, edit] of refusals) {
    test(`not lowered: ${name}`, async () => {
      const changed = edit(CLOUD);
      expect(changed).not.toBe(CLOUD);
      const l = await lower(changed);
      expect(l.kernels).toEqual([]);
      expect(notes(l).join(" | ")).toContain(reason);
    });
  }

  /** CLOUD with the version guard and writers that bump the version: in place, through a helper, in the caller. */
  const VERSIONED = CLOUD.replace("  const n = cloud.count,", "  if (uploaded === cloud.version) return uploaded;\n  const n = cloud.count,")
    .replace("export function upload(device, cloud, buffer, ox, oy, oz) {", "export function upload(device, cloud, buffer, uploaded, ox, oy, oz) {")
    .replace("count: n,", "count: n, version: 0,") + `
function bump(cloud) { cloud.version = cloud.version + 1 | 0; }
function store(cloud, i, x) { cloud.positions[i * 3] = x; }
export function move(cloud, i, x) { store(cloud, i, x); bump(cloud); }
export function tint(cloud, i, c) { const col = cloud.colors; col[i * 4] = c; cloud.version = cloud.version + 1 | 0; }
export function clear(cloud) { cloud.positions.fill(0); bump(cloud); }
`;
  const proofOf = (l: Awaited<ReturnType<typeof lower>>) => [l.kernels[0]?.version ?? null, l.notes[0]?.reason ?? null];
  test("residency: the version guard and every writer's bump prove the inputs change only with the version", async () => {
    expect(proofOf(await lower(VERSIONED))).toEqual([{ object: "cloud", key: "version", inputs: ["src", "col"] }, null]);
  });
  const unproven: [string, string, (s: string) => string][] = [
    ["a write without a bump", "'positions' is written in poke without a change of 'version'", (s) => `${s}\nexport function poke(cloud) { cloud.positions[0] = 1; }\n`],
    ["an input returned", "an input is returned by positionsOf", (s) => `${s}\nexport function positionsOf(cloud) { return cloud.positions; }\n`],
    ["a write in an async function", "in an async function", (s) => `${s}\nexport async function later(cloud) { await null; cloud.colors.fill(1); bump(cloud); }\n`],
    ["an input captured by a closure", "captured by a closure", (s) => `${s}\nexport function writer(cloud) { const p = cloud.positions; return () => { p[0] = 2; }; }\n`],
    ["an input in a module variable", "stored in a module variable", (s) => `${s}\nlet kept = null;\nexport function keep(cloud) { kept = cloud.positions; }\nexport function poke() { kept[0] = 1; }\n`],
  ];
  for (const [name, reason, edit] of unproven) {
    test(`residency not proven: ${name}`, async () => {
      const [version, note] = proofOf(await lower(edit(VERSIONED)));
      expect(version).toBeNull();
      expect(note).toContain(reason);
    });
  }
});
