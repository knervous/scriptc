// The substitute of recipes/lite-billboard.intrinsics.json: `uploadBillboardInstances` from Babylon Lite, with its
// floating-origin re-base on the GPU. Original code, written for the recipe.
//
// With a floating origin (large-world mode), the library re-bases every billboard each frame the camera moves: each
// instance's 16 floats are copied, the first three replaced by its anchor (f64) minus the origin (f64), stored as f32,
// and the whole array uploaded with `queue.writeBuffer`. Here that work is a kernel whose output never comes to the
// CPU: its inputs are resident (uploaded only when the system's version changes), its output is resident, and the
// result is copied on the device into the instance buffer the library draws from.
//
// - On the CPU lane (no kernel host, no device yet, or under the build's equivalence check) this is the library's
//   algorithm, step for step, so the recipe is exact there.
// - On the GPU lane the re-base is f32 arithmetic (WGSL has no f64), so the anchors and the origin are split into f32
//   pairs (hi = fround(x), lo = fround(x - hi)) and the kernel computes (hi - oHi) + (lo - oLo), where an f32 anchor
//   alone would lose everything below f32 resolution 4,000 km out. Measured against the library's own result
//   (tests/wgsl-kernels/billboard-rebase.ts): within 1 ulp, except where the anchor and the origin nearly cancel,
//   which leaves a few nanometres (the pairs hold about 48 of the anchor's 53 bits). The kernel is declared relaxed.
// - The library's other paths (no floating origin, a version already uploaded, no sprites) are its own, unchanged.
import { kernel, kernelLane, LANE_CPU, resident, useKernelDevice, type Resident } from "../../../packages/intrinsics/kernel.ts";

/** 64-byte billboard instance records (16 f32: position, size, uv min and max, rotation, pivot, color), as layout
 * views read and write them. */
export class InstanceRecords {
  readonly view: DataView;
  readonly length: number;
  constructor(data: Float32Array, length: number) { this.view = new DataView(data.buffer, data.byteOffset, length * 64); this.length = length; }
  getF0(i: number): number { return this.view.getFloat32(i * 64 + 0, true); }
  setF0(i: number, v: number): void { this.view.setFloat32(i * 64 + 0, v, true); }
  getF1(i: number): number { return this.view.getFloat32(i * 64 + 4, true); }
  setF1(i: number, v: number): void { this.view.setFloat32(i * 64 + 4, v, true); }
  getF2(i: number): number { return this.view.getFloat32(i * 64 + 8, true); }
  setF2(i: number, v: number): void { this.view.setFloat32(i * 64 + 8, v, true); }
  getF3(i: number): number { return this.view.getFloat32(i * 64 + 12, true); }
  setF3(i: number, v: number): void { this.view.setFloat32(i * 64 + 12, v, true); }
  getF4(i: number): number { return this.view.getFloat32(i * 64 + 16, true); }
  setF4(i: number, v: number): void { this.view.setFloat32(i * 64 + 16, v, true); }
  getF5(i: number): number { return this.view.getFloat32(i * 64 + 20, true); }
  setF5(i: number, v: number): void { this.view.setFloat32(i * 64 + 20, v, true); }
  getF6(i: number): number { return this.view.getFloat32(i * 64 + 24, true); }
  setF6(i: number, v: number): void { this.view.setFloat32(i * 64 + 24, v, true); }
  getF7(i: number): number { return this.view.getFloat32(i * 64 + 28, true); }
  setF7(i: number, v: number): void { this.view.setFloat32(i * 64 + 28, v, true); }
  getF8(i: number): number { return this.view.getFloat32(i * 64 + 32, true); }
  setF8(i: number, v: number): void { this.view.setFloat32(i * 64 + 32, v, true); }
  getF9(i: number): number { return this.view.getFloat32(i * 64 + 36, true); }
  setF9(i: number, v: number): void { this.view.setFloat32(i * 64 + 36, v, true); }
  getF10(i: number): number { return this.view.getFloat32(i * 64 + 40, true); }
  setF10(i: number, v: number): void { this.view.setFloat32(i * 64 + 40, v, true); }
  getF11(i: number): number { return this.view.getFloat32(i * 64 + 44, true); }
  setF11(i: number, v: number): void { this.view.setFloat32(i * 64 + 44, v, true); }
  getF12(i: number): number { return this.view.getFloat32(i * 64 + 48, true); }
  setF12(i: number, v: number): void { this.view.setFloat32(i * 64 + 48, v, true); }
  getF13(i: number): number { return this.view.getFloat32(i * 64 + 52, true); }
  setF13(i: number, v: number): void { this.view.setFloat32(i * 64 + 52, v, true); }
  getF14(i: number): number { return this.view.getFloat32(i * 64 + 56, true); }
  setF14(i: number, v: number): void { this.view.setFloat32(i * 64 + 56, v, true); }
  getF15(i: number): number { return this.view.getFloat32(i * 64 + 60, true); }
  setF15(i: number, v: number): void { this.view.setFloat32(i * 64 + 60, v, true); }
}

export interface RebaseIo {
  src: InstanceRecords; hi: Float32Array; lo: Float32Array; dest: InstanceRecords;
  xh: number; xl: number; yh: number; yl: number; zh: number; zl: number;
}
/** One instance: its anchor minus the origin, as f32 pairs, then the other 13 floats as they are. */
export function rebaseBody(i: number, io: RebaseIo): void {
  const s = io.src, d = io.dest;
  d.setF0(i, (io.hi[i * 3] - io.xh) + (io.lo[i * 3] - io.xl));
  d.setF1(i, (io.hi[i * 3 + 1] - io.yh) + (io.lo[i * 3 + 1] - io.yl));
  d.setF2(i, (io.hi[i * 3 + 2] - io.zh) + (io.lo[i * 3 + 2] - io.zl));
  d.setF3(i, s.getF3(i)); d.setF4(i, s.getF4(i)); d.setF5(i, s.getF5(i)); d.setF6(i, s.getF6(i));
  d.setF7(i, s.getF7(i)); d.setF8(i, s.getF8(i)); d.setF9(i, s.getF9(i)); d.setF10(i, s.getF10(i));
  d.setF11(i, s.getF11(i)); d.setF12(i, s.getF12(i)); d.setF13(i, s.getF13(i)); d.setF14(i, s.getF14(i));
  d.setF15(i, s.getF15(i));
}
export const rebase = kernel({ name: "billboard_rebase", precision: "relaxed", tolerance: { ulps: 2, abs: 0.000001 }, workgroupSize: 64 }, rebaseBody);

/** What the GPU path keeps per billboard system: the arrays it mirrors, its own split anchors and output, and their
 * residents. */
interface Mirror {
  system: unknown;
  data: Float32Array;
  anchor: Float64Array;
  version: number;
  io: RebaseIo;
  src: Resident<InstanceRecords>;
  hi: Resident<Float32Array>;
  lo: Resident<Float32Array>;
  dest: Resident<InstanceRecords>;
}
const mirrors: Mirror[] = [];
let deviceGiven = false;

function mirrorOf(system: any): Mirror {
  const data = system._instanceData as Float32Array, anchor = system._anchor as Float64Array;
  for (let k = 0; k < mirrors.length; k++) {
    const m = mirrors[k]!;
    if (m.system !== system) continue;
    if (m.data === data && m.anchor === anchor) return m;
    // The library grew its arrays: drop the old residents (inputs and an output nothing reads back).
    void m.src.release(); void m.hi.release(); void m.lo.release(); void m.dest.release();
    mirrors.splice(k, 1);
    break;
  }
  const records = data.length / 16;
  const io: RebaseIo = { src: new InstanceRecords(data, records), hi: new Float32Array(records * 3), lo: new Float32Array(records * 3),
    dest: new InstanceRecords(new Float32Array(records * 16), records), xh: 0, xl: 0, yh: 0, yl: 0, zh: 0, zl: 0 };
  const m: Mirror = { system, data, anchor, version: -1, io, src: resident(io.src, "billboard instances"), hi: resident(io.hi, "billboard anchors hi"),
    lo: resident(io.lo, "billboard anchors lo"), dest: resident(io.dest, "billboard instances re-based") };
  mirrors.push(m);
  return m;
}

/** The re-base on the device, into `instanceBuffer`; false when the device copy did not happen (the caller then
 * runs the library's algorithm). */
function rebaseOnDevice(system: any, instanceBuffer: unknown, foX: number, foY: number, foZ: number): boolean {
  const count = system.count as number;
  const m = mirrorOf(system);
  const io = m.io;
  if (m.version !== system._version) {
    // The system changed: split its anchors, and hand the inputs to the device.
    const anchor = m.anchor;
    for (let k = 0; k < count * 3; k++) { const a = anchor[k]!, h = Math.fround(a); io.hi[k] = h; io.lo[k] = Math.fround(a - h); }
    m.src.write(); m.hi.write(); m.lo.write();
    m.version = system._version;
  }
  io.xh = Math.fround(foX); io.xl = Math.fround(foX - io.xh);
  io.yh = Math.fround(foY); io.yl = Math.fround(foY - io.yh);
  io.zh = Math.fround(foZ); io.zl = Math.fround(foZ - io.zh);
  // Every written binding is resident: the run settles when it is submitted, and the copy below is queued after it.
  void rebase.run(count, io);
  return m.dest.copyTo(instanceBuffer, 0, 0, count * 64);
}

/** The library's scratch sizing for the re-base (its own `ensureBillboardInstanceSortScratch`). */
function ensureScratch(scratch: any, count: number): void {
  if (scratch._capacity >= count) return;
  scratch._capacity = count;
  scratch._sortedInstanceData = new Float32Array(count * 16);
  scratch._sortIndices = new Uint32Array(count);
  scratch._sortDepths = new Float32Array(count);
}

/** `uploadBillboardInstances(device, system, instanceBuffer, uploadedVersion, foX, foY, foZ, foScratch)` in Babylon Lite:
 * the uploaded version it answers, and the instance buffer holding the system's instances. */
export function uploadBillboardInstances(device: any, system: any, instanceBuffer: any, uploadedVersion: number, foX = 0, foY = 0, foZ = 0, foScratch: any = null): number {
  if (uploadedVersion === system._version) return uploadedVersion;
  if (system.count === 0) {
    system._dirtyMin = 0;
    system._dirtyMax = 0;
    return system._version;
  }
  if ((foX !== 0 || foY !== 0 || foZ !== 0) && foScratch) {
    if (!deviceGiven) { deviceGiven = true; void useKernelDevice(device); }
    if (kernelLane("billboard_rebase") !== LANE_CPU && rebaseOnDevice(system, instanceBuffer, foX, foY, foZ)) {
      system._dirtyMin = 0;
      system._dirtyMax = 0;
      return system._version;
    }
    const count = system.count as number;
    ensureScratch(foScratch, count);
    const source = system._instanceData as Float32Array, anchor = system._anchor as Float64Array, out = foScratch._sortedInstanceData as Float32Array;
    for (let index = 0; index < count; index++) {
      const base = index * 16, at = index * 3;
      out[base] = anchor[at]! - foX;
      out[base + 1] = anchor[at + 1]! - foY;
      out[base + 2] = anchor[at + 2]! - foZ;
      for (let field = 3; field < 16; field++) out[base + field] = source[base + field]!;
    }
    device.queue.writeBuffer(instanceBuffer, 0, out.buffer, out.byteOffset, count * 64);
    system._dirtyMin = 0;
    system._dirtyMax = 0;
    return system._version;
  }
  let low: number, high: number;
  if (uploadedVersion === -1) { low = 0; high = system.count; } else { low = system._dirtyMin; high = Math.min(system._dirtyMax, system.count); }
  if (high > low) {
    const data = system._instanceData as Float32Array;
    device.queue.writeBuffer(instanceBuffer, low * 64, data.buffer, data.byteOffset + low * 64, (high - low) * 64);
  }
  system._dirtyMin = 0;
  system._dirtyMax = 0;
  return system._version;
}
