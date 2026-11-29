// The upload-kernel analysis (upload-kernels.ts) on small libraries written for these tests: the site it lowers, the
// module it generates, the rewrite of the library's text, and one refusal per condition of the proof.
import { describe, expect, test } from "vitest";
import { explainField, generateSiteModule, scanUploadSites } from "./upload-kernels.js";

/** A point cloud library: f64 positions and f32 colors, versioned; `uploadCloud` re-bases the positions against an
 * origin into a scratch staging array of 8-float records and uploads it. Writers bump the version themselves, through
 * a helper, or in their caller. */
const CLOUD = `
var F32 = Float32Array;
export function createCloud(capacity) {
  return { count: 0, version: 0, positions: new Float64Array(capacity * 3), colors: new F32(capacity * 4), staging: new F32(capacity * 8) };
}
function bump(cloud) { cloud.version = cloud.version + 1 | 0; }
function store(cloud, i, x, y, z, rgba) {
  cloud.positions[i * 3] = x; cloud.positions[i * 3 + 1] = y; cloud.positions[i * 3 + 2] = z;
  cloud.colors.set(rgba, i * 4);
}
export function addPoint(cloud, x, y, z, rgba) { const i = cloud.count++; store(cloud, i, x, y, z, rgba); bump(cloud); return i; }
export function movePoint(cloud, i, x, y, z) {
  const p = cloud.positions;
  p[i * 3] = x; p[i * 3 + 1] = y; p[i * 3 + 2] = z;
  cloud.version = cloud.version + 1 | 0;
}
export function nearest(cloud, x) { let best = 0; for (let i = 0; i < cloud.count; i++) if (Math.abs(cloud.positions[i * 3] - x) < Math.abs(cloud.positions[best * 3] - x)) best = i; return best; }
export function uploadCloud(device, cloud, buffer, uploaded, ox, oy, oz) {
  if (uploaded === cloud.version) return uploaded;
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
  return cloud.version;
}
`;

const scan = (text: string, extra: { file: string; text: string }[] = []) =>
  scanUploadSites([{ file: "/lib/cloud.js", text, scope: "cloud-lib", sites: true }, ...extra.map((e) => ({ ...e, scope: "cloud-lib", sites: true }))]);
const site = (text: string, extra: { file: string; text: string }[] = []) => {
  const r = scan(text, extra);
  const s = r.report.sites.find((x) => x.function === "uploadCloud");
  expect(s).toBeDefined();
  return s!;
};

describe("upload kernels: the analysis", () => {
  test("the cloud upload qualifies: f64 positions as pairs, versioned inputs, a scratch output", () => {
    const s = site(CLOUD);
    expect([s.verdict, s.reason]).toEqual(["lowerable", undefined]);
    expect(s).toMatchObject({ precision: "relaxed", recordBytes: 32, version: "cloud.version", scalars: ["ox", "oy", "oz"],
      inputs: [{ name: "src", field: "positions", kind: "f64" }, { name: "col", field: "colors", kind: "f32" }] });
  });

  test("the generated kernel: pair differences, a literal, copies", () => {
    const { plans } = scan(CLOUD);
    const text = generateSiteModule(plans[0]!, "upload_cloud_test", "./kernel.ts");
    expect(text).toContain("d.setF0(i, (io.in_src_hi[i * 3] - io.s0_hi) + (io.in_src_lo[i * 3] - io.s0_lo));");
    expect(text).toContain("d.setF3(i, 1);");
    expect(text).toContain("d.setF4(i, io.in_col[i * 4]);");
    expect(text).toContain("d.setF7(i, io.in_col[i * 4 + 3]);");
    expect(text).toContain('kernel({ name: "upload_cloud_test", precision: "relaxed", tolerance: { ulps: 2, abs: 0.000001 }, workgroupSize: 64 }, body)');
    expect(text).toContain("return m.out.copyTo(target, targetOffset, 0, byteLength);");
    // The GPU path waits until the kernel host took the library's own device.
    expect(text).toContain("if (device !== handed || !deviceOk) return false;");
  });

  test("a loop of copies only is exact", () => {
    const copies = CLOUD.replace("out[b] = src[a] - ox;\n    out[b + 1] = src[a + 1] - oy;\n    out[b + 2] = src[a + 2] - oz;", "out[b] = src[a];\n    out[b + 1] = src[a + 1];\n    out[b + 2] = src[a + 2];");
    expect(site(copies)).toMatchObject({ verdict: "lowerable", precision: "exact", scalars: [] });
  });

  test("every write the version proof rests on is covered: in the writer, through a helper, in the caller", () => {
    const files = [{ file: "/lib/cloud.js", text: CLOUD, scope: "cloud-lib", sites: true }];
    const writes = explainField(files, "positions", "version").filter((u) => u.covered !== undefined);
    expect(writes.map((u) => [u.at.replace(/^cloud-lib /, ""), u.kind, u.covered])).toEqual([
      ["/lib/cloud.js:8", "elemWrite", true], ["/lib/cloud.js:8", "elemWrite", true], ["/lib/cloud.js:8", "elemWrite", true],
      ["/lib/cloud.js:14", "elemWrite", true], ["/lib/cloud.js:14", "elemWrite", true], ["/lib/cloud.js:14", "elemWrite", true],
    ]);
  });

  const refusals: [string, string, (s: string) => string, { file: string; text: string }[]?][] = [
    ["no version guard", "no version guard", (s) => s.replace("if (uploaded === cloud.version) return uploaded;", "")],
    ["a write without a version change", "'positions' is written at cloud-lib /lib/cloud.js:", (s) => s.replace("store(cloud, i, x, y, z, rgba); bump(cloud);", "store(cloud, i, x, y, z, rgba);")],
    ["a writer passed as a value (its callers are not all visible)", "without a change of 'cloud.version'", (s) => s.replace("export function nearest", "export const writers = [store];\nexport function nearest")],
    ["an input that escapes", "the input 'positions' escapes", (s) => s.replace("export function nearest", "export function positionsOf(cloud) { return cloud.positions; }\nexport function nearest")],
    ["a string-keyed access", "the input 'positions' escapes (string-keyed access)", (s) => s.replace("export function nearest", "export function peek(cloud) { return cloud[\"positions\"][0]; }\nexport function nearest")],
    ["a writer in an async function", "written in an async function", (s) => s.replace("export function movePoint(cloud, i, x, y, z) {", "export async function movePoint(cloud, i, x, y, z) {\n  await null;")],
    ["the output read on the CPU", "the uploaded array 'staging' is not scratch: the CPU reads it", (s) => s.replace("export function nearest", "export function stagedX(cloud) { return cloud.staging[0]; }\nexport function nearest")],
    ["the output uploaded elsewhere without a full write", "the uploaded array 'staging' is not scratch", (s) => s.replace("export function nearest", "export function resend(device, cloud, buffer) { const o = cloud.staging; device.queue.writeBuffer(buffer, 0, o.buffer, o.byteOffset, cloud.count * 32); }\nexport function nearest")],
    ["a loop that does not start at 0", "the loop starts at '1', not 0", (s) => s.replace("for (let i = 0; i < n; i++)", "for (let i = 1; i < n; i++)")],
    ["a sub-range upload", "a sub-range upload", (s) => s.replace("out.buffer, out.byteOffset, n * 32", "out.buffer, out.byteOffset + 32, n * 32")],
    ["a product in a value", "'*' in a stored value", (s) => s.replace("out[b] = src[a] - ox;", "out[b] = src[a] * ox;")],
    ["a gather", "is neither an index", (s) => s.replace("const b = i * 8, a = i * 3;", "const b = i * 8, a = col[i] * 3;")],
    ["a statement between the loop and its upload", "statements stand between the producing loop and its upload", (s) => s.replace("  device.queue.writeBuffer(buffer, 0, out.buffer", "  cloud.sent = n;\n  device.queue.writeBuffer(buffer, 0, out.buffer")],
    ["a record not written whole", "the loop writes 7 of each record's 8 elements", (s) => s.replace("    out[b + 3] = 1;\n", "")],
    ["an upload size that is not the loop's", "the upload's size 'n*16' is not the loop's n × 32 bytes", (s) => s.replace("n * 32", "n * 16")],
    ["an input of another object", "the input 'src' is a field of 'other'", (s) => s.replace("uploadCloud(device, cloud, buffer, uploaded, ox, oy, oz) {", "uploadCloud(device, cloud, buffer, uploaded, ox, oy, oz, other) {").replace("src = cloud.positions", "src = other.positions")],
    ["a queue that is not a device's", "the queue is 'q'", (s) => s.replace("device.queue.writeBuffer(buffer, 0, out.buffer", "q.writeBuffer(buffer, 0, out.buffer")],
    ["an element type that is not known", "the element type of 'colors' is not known", (s) => s.replace("colors: new F32(capacity * 4)", "colors: makeColors(capacity)")],
  ];
  for (const [name, reason, edit] of refusals) {
    test(`refused: ${name}`, () => {
      const changed = edit(CLOUD);
      expect(changed).not.toBe(CLOUD);
      const s = site(changed);
      expect(s.verdict).toBe("refused");
      expect(s.reason).toContain(reason);
    });
  }
});
