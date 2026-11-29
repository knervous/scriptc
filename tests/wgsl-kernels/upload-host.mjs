// The `test:upload` host module (upload.d.ts) for upload-cloud-gpu.ts: the device and buffer the program uploads
// with, and the comparison of what the buffer holds against the program's expected records. It uses the kernel
// host's device; with none yet (the CPU lane, or a host waiting for the program's device) it asks for its own.
export function createModules({ host }) {
  let own = null, ownDevice = null;
  const deviceOf = async () => host.device ?? ownDevice ?? (ownDevice = await (own ??= navigator.gpu.requestAdapter().then((a) => a.requestDevice())));
  const read = async (buffer, bytes) => {
    const device = host.device ?? ownDevice;
    const out = device.createBuffer({ size: bytes, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    const enc = device.createCommandEncoder();
    enc.copyBufferToBuffer(buffer, 0, out, 0, bytes);
    device.queue.submit([enc.finish()]);
    await out.mapAsync(GPUMapMode.READ);
    const got = new Float32Array(out.getMappedRange().slice(0));
    out.unmap(); out.destroy();
    return got;
  };
  const ulp = (x) => { const a = Math.abs(x); return a < 1.1754943508222875e-38 ? 1.401298464324817e-45 : 2 ** (Math.floor(Math.log2(a)) - 23); };
  return {
    "test:upload": {
      device: () => deviceOf(),
      frame: () => new Promise((r) => setTimeout(r, 0)),
      buffer: (size) => (host.device ?? ownDevice).createBuffer({ label: "upload target", size, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC }),
      maxUlps: async (buffer, expected, records) => {
        const got = await read(buffer, records * 32);
        let worst = 0;
        for (let i = 0; i < records; i++) for (let c = 0; c < 3; c++) worst = Math.max(worst, Math.abs(got[i * 8 + c] - expected[i * 8 + c]) / ulp(expected[i * 8 + c]));
        return worst;
      },
      mismatches: async (buffer, expected, records) => {
        const got = new Uint32Array((await read(buffer, records * 32)).buffer), want = new Uint32Array(expected.buffer, expected.byteOffset, records * 8);
        let bad = 0;
        for (let i = 0; i < records; i++) for (let c = 3; c < 8; c++) if (got[i * 8 + c] !== want[i * 8 + c]) bad++;
        return bad;
      },
    },
  };
}
