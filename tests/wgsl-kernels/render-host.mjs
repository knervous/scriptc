// The `test:render` host module (render.d.ts) for resident-render.ts: a point-list render pass into a 64x64 rgba8unorm
// target from a vertex buffer of 16-byte records (x, y as i32 pixel coordinates, rgba as u32), then an FNV-1a hash of
// the pixels. It renders on the kernel host's device, so a resident's buffer can be drawn directly; with no kernel
// device (the CPU lane, or a host waiting for the program's device) it asks for its own, which `renderDevice` hands
// to the program.
const SIZE = 64, ROW = SIZE * 4;
const SHADER = `
struct O { @builtin(position) p: vec4f, @location(0) @interpolate(flat) c: u32 }
@vertex fn vs(@location(0) v: vec4<i32>) -> O {
  let x = (f32(v.x) + 0.5) / ${SIZE / 2}.0 - 1.0;
  let y = 1.0 - (f32(v.y) + 0.5) / ${SIZE / 2}.0;
  return O(vec4f(x, y, 0.0, 1.0), bitcast<u32>(v.z));
}
@fragment fn fs(i: O) -> @location(0) vec4f { return unpack4x8unorm(i.c); }`;

export function createModules({ host }) {
  let own = null, ownDevice = null;
  const deviceOf = async () => host.device ?? (ownDevice = await (own ??= navigator.gpu.requestAdapter().then((a) => a.requestDevice())));
  const pipelines = new WeakMap();
  const pipelineOf = (device) => {
    let p = pipelines.get(device);
    if (p) return p;
    const module = device.createShaderModule({ code: SHADER });
    p = device.createRenderPipeline({
      layout: "auto",
      vertex: { module, entryPoint: "vs", buffers: [{ arrayStride: 16, attributes: [{ shaderLocation: 0, offset: 0, format: "sint32x4" }] }] },
      fragment: { module, entryPoint: "fs", targets: [{ format: "rgba8unorm" }] },
      primitive: { topology: "point-list" },
    });
    pipelines.set(device, p);
    return p;
  };
  const render = async (device, vertices, count) => {
    const target = device.createTexture({ size: [SIZE, SIZE], format: "rgba8unorm", usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
    const out = device.createBuffer({ size: ROW * SIZE, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    const enc = device.createCommandEncoder();
    const pass = enc.beginRenderPass({ colorAttachments: [{ view: target.createView(), loadOp: "clear", storeOp: "store", clearValue: { r: 0, g: 0, b: 0, a: 0 } }] });
    pass.setPipeline(pipelineOf(device));
    pass.setVertexBuffer(0, vertices);
    pass.draw(count);
    pass.end();
    enc.copyTextureToBuffer({ texture: target }, { buffer: out, bytesPerRow: ROW }, [SIZE, SIZE]);
    device.queue.submit([enc.finish()]);
    await out.mapAsync(GPUMapMode.READ);
    const px = new Uint8Array(out.getMappedRange());
    let h = 0x811c9dc5;
    for (let k = 0; k < px.length; k++) h = Math.imul(h ^ px[k], 16777619);
    out.unmap(); out.destroy(); target.destroy();
    return h >>> 0;
  };
  return {
    "test:render": {
      draw: async (vertices, count) => render(await deviceOf(), vertices, count),
      renderDevice: () => deviceOf(),
      ownedBuffer: (size) => {
        if (!host.device && !own) throw new Error("ownedBuffer before renderDevice");
        const device = host.device ?? ownDevice;
        return device.createBuffer({ label: "renderer-owned vertices", size, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
      },
      uploadInto: (buffer, bytes) => (host.device ?? ownDevice).queue.writeBuffer(buffer, 0, bytes.slice()),
      drawBytes: async (bytes, count) => {
        const device = await deviceOf();
        const vertices = device.createBuffer({ size: Math.max(16, bytes.byteLength), usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
        device.queue.writeBuffer(vertices, 0, bytes.slice());
        const h = await render(device, vertices, count);
        vertices.destroy();
        return h;
      },
    },
  };
}
