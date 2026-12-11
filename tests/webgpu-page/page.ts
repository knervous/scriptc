// WebGPU on a page, drawn the same by a native page program and by a browser (run.mjs compares them): a multisampled
// triangle, a textured quad, a compute pass read back, render bundles, a canvas that changes size, canvases under and
// over other content, images, pipelines made aside, and errors.
import type { Adapter, Buffer, Context, Device, Encoder, Gpu, GpuError, Pass, Pipeline, Texture, View } from "./gpu.ts";

const say = (...parts: (string | number | boolean)[]): void => console.log("gpu:", parts.join(" "));
const frame = (): Promise<void> => new Promise((done) => requestAnimationFrame(() => done()));
const BUFFER = { MAP_READ: 1, COPY_SRC: 4, COPY_DST: 8, INDEX: 16, VERTEX: 32, UNIFORM: 64, STORAGE: 128 };
const TEXTURE = { COPY_DST: 2, BINDING: 4, TARGET: 16 };

function canvas(x: number, y: number, w: number, h: number, scale = 2): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = w * scale;
  c.height = h * scale;
  c.style.cssText = `position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px`;
  document.body.append(c);
  return c;
}

function box(x: number, y: number, w: number, h: number, color: string): void {
  const b = document.createElement("div");
  b.style.cssText = `position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px;background:${color}`;
  document.body.append(b);
}

class PooledExtent {
  width: number;
  height: number;
  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
  }
}
class PooledTexture {
  format = "rgba8unorm";
  usage = TEXTURE.BINDING;
  size: PooledExtent;
  constructor(width: number, height: number) {
    this.size = new PooledExtent(width, height);
  }
}

async function main(): Promise<void> {
  const gpu = (navigator as unknown as { gpu?: Gpu }).gpu;
  if (!gpu) return say("no navigator.gpu");
  const adapter: Adapter | null = await gpu.requestAdapter();
  if (!adapter) return say("no adapter");
  const d: Device = await adapter.requestDevice();
  const format = gpu.getPreferredCanvasFormat();
  const uncaptured: string[] = [];
  d.onuncapturederror = (e) => {
    uncaptured.push(e.error.message.length > 0 ? "an error" : "no message");
  };
  const context = (c: HTMLCanvasElement, alphaMode = "opaque"): Context => {
    const made = c.getContext("webgpu") as unknown as Context;
    made.configure({ device: d, format, alphaMode });
    return made;
  };
  const buffer = (data: Float32Array | Uint32Array, usage: number): Buffer => {
    const b = d.createBuffer({ size: data.byteLength, usage: usage | BUFFER.COPY_DST });
    d.queue.writeBuffer(b, 0, data);
    return b;
  };
  const pass = (e: Encoder, t: Texture, clear: number[], resolveTarget?: View): Pass =>
    e.beginRenderPass({ colorAttachments: [{ view: t.createView(), clearValue: clear, loadOp: "clear", storeOp: "store", resolveTarget }] });

  // A triangle with a colour at each corner, through a multisampled texture.
  const corners = d.createShaderModule({ code: `
    struct V { @builtin(position) at: vec4f, @location(0) color: vec4f }
    @vertex fn vs(@location(0) at: vec2f, @location(1) color: vec4f) -> V { return V(vec4f(at, 0, 1), color); }
    @fragment fn fs(v: V) -> @location(0) vec4f { return v.color; }` });
  const layout = [{ arrayStride: 24, attributes: [{ shaderLocation: 0, offset: 0, format: "float32x2" }, { shaderLocation: 1, offset: 8, format: "float32x4" }] }];
  const colored = (count: number): Pipeline => d.createRenderPipeline({ layout: "auto", multisample: { count }, vertex: { module: corners, entryPoint: "vs", buffers: layout }, fragment: { module: corners, entryPoint: "fs", targets: [{ format }] } });
  const triangle = buffer(new Float32Array([0, 0.8, 1, 0, 0, 1, -0.8, -0.8, 0, 1, 0, 1, 0.8, -0.8, 0, 0, 1, 1]), BUFFER.VERTEX);
  {
    const to = context(canvas(10, 10, 200, 150)).getCurrentTexture();
    const smooth = d.createTexture({ size: [to.width, to.height], sampleCount: 4, format, usage: TEXTURE.TARGET });
    const e = d.createCommandEncoder();
    const p = pass(e, smooth, [0.1, 0.1, 0.2, 1], to.createView());
    p.setPipeline(colored(4));
    p.setVertexBuffer(0, triangle);
    p.draw(3);
    p.end();
    d.queue.submit([e.finish()]);
    say("triangle", to.width, to.height);
  }

  // A textured quad: a small texture, smoothed across most of the canvas and not at its right edge.
  {
    const texels = new Uint8Array(8 * 8 * 4);
    for (let i = 0; i < 64; i++) texels.set([(i % 8) * 36, (i >> 3) * 36, (i + (i >> 3)) % 2 ? 255 : 0, 255], i * 4);
    const t = d.createTexture({ size: [8, 8], format: "rgba8unorm", usage: TEXTURE.COPY_DST | TEXTURE.BINDING });
    d.queue.writeTexture({ texture: t }, texels, { bytesPerRow: 32 }, [8, 8]);
    const module = d.createShaderModule({ code: `
      struct V { @builtin(position) at: vec4f, @location(0) uv: vec2f }
      @group(0) @binding(0) var smoothed: sampler; @group(0) @binding(1) var image: texture_2d<f32>; @group(0) @binding(2) var sharp: sampler;
      @vertex fn vs(@builtin(vertex_index) i: u32) -> V { let uv = vec2f(f32(i & 1), f32(i >> 1)); return V(vec4f((uv * 2 - 1) * vec2f(0.9, -0.9), 0, 1), uv); }
      @fragment fn fs(v: V) -> @location(0) vec4f { let a = textureSample(image, smoothed, v.uv); let b = textureSample(image, sharp, v.uv); return select(a, b, v.uv.x > 0.75); }` });
    const p0 = d.createRenderPipeline({ layout: "auto", vertex: { module }, fragment: { module, targets: [{ format }] }, primitive: { topology: "triangle-strip" } });
    const group = d.createBindGroup({ layout: p0.getBindGroupLayout(0), entries: [{ binding: 0, resource: d.createSampler({ magFilter: "linear" }) }, { binding: 1, resource: t.createView() }, { binding: 2, resource: d.createSampler() }] });
    const e = d.createCommandEncoder();
    const p = pass(e, context(canvas(220, 10, 200, 150)).getCurrentTexture(), [0, 0, 0, 1]);
    p.setPipeline(p0);
    p.setBindGroup(0, group);
    p.draw(4);
    p.end();
    d.queue.submit([e.finish()]);
  }

  // A compute pass, read back; the writes before it land in order, also two to one place.
  {
    const module = d.createShaderModule({ code: `@group(0) @binding(0) var<storage, read_write> n: array<u32>; @compute @workgroup_size(4) fn main(@builtin(global_invocation_id) i: vec3u) { n[i.x] = n[i.x] * n[i.x] + i.x; }` });
    const p0 = d.createComputePipeline({ layout: "auto", compute: { module } });
    const n = d.createBuffer({ size: 32, usage: BUFFER.STORAGE | BUFFER.COPY_SRC | BUFFER.COPY_DST });
    const back = d.createBuffer({ size: 32, usage: BUFFER.MAP_READ | BUFFER.COPY_DST });
    d.queue.writeBuffer(n, 0, new Uint32Array([9, 9, 9, 9, 9, 9, 9, 9]));
    d.queue.writeBuffer(n, 0, new Uint32Array([1, 2, 3, 4, 5, 6]));
    d.queue.writeBuffer(n, 8, new Uint32Array([7]));
    const run = (): void => {
      const e = d.createCommandEncoder();
      const p = e.beginComputePass();
      p.setPipeline(p0);
      p.setBindGroup(0, d.createBindGroup({ layout: p0.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: n } }] }));
      p.dispatchWorkgroups(2);
      p.end();
      e.copyBufferToBuffer(n, 0, back, 0, 32);
      d.queue.submit([e.finish()]);
    };
    const read = async (): Promise<string> => {
      await back.mapAsync(1);
      const text = [...new Uint32Array(back.getMappedRange())].join();
      back.unmap();
      return text;
    };
    run();
    say("computed", await read());
    d.queue.writeBuffer(n, 4, new Uint32Array([100]));
    run();
    d.queue.writeBuffer(n, 0, new Uint32Array([0, 0, 0]));
    say("then", await read());
    await d.queue.onSubmittedWorkDone();
  }

  // Render bundles: an indexed quad drawn by two bundles, in two viewports.
  {
    const quad = buffer(new Float32Array([-0.5, -0.5, 1, 1, 0, 1, 0.5, -0.5, 0, 1, 1, 1, -0.5, 0.5, 1, 0, 1, 1, 0.5, 0.5, 1, 1, 1, 1]), BUFFER.VERTEX);
    const order = buffer(new Uint32Array([0, 1, 2, 2, 1, 3]), BUFFER.INDEX);
    const plain = colored(1);
    const bundle = (indexed: boolean) => {
      const b = d.createRenderBundleEncoder({ colorFormats: [format] });
      b.setPipeline(plain);
      b.setVertexBuffer(0, indexed ? quad : triangle);
      if (indexed) {
        b.setIndexBuffer(order, "uint32");
        b.drawIndexed(6);
      } else b.draw(3);
      return b.finish();
    };
    const bundles = [bundle(true), bundle(false)];
    const e = d.createCommandEncoder();
    const p = pass(e, context(canvas(430, 10, 200, 150)).getCurrentTexture(), [0.2, 0.2, 0.2, 1]);
    p.setViewport(0, 0, 200, 300, 0, 1);
    p.executeBundles(bundles);
    p.setViewport(200, 0, 200, 300, 0, 1);
    p.setScissorRect(200, 0, 200, 150);
    p.executeBundles([bundles[0]!]);
    p.end();
    d.queue.submit([e.finish()]);
  }

  // A canvas that changes size, drawn again each time.
  {
    const plain = colored(1);
    const c = canvas(10, 170, 100, 60, 1);
    const to = context(c);
    const draw = (): void => {
      const e = d.createCommandEncoder();
      const t = to.getCurrentTexture();
      const p = pass(e, t, [0.9, 0.8, 0.1, 1]);
      p.setPipeline(plain);
      p.setVertexBuffer(0, triangle);
      p.draw(3);
      p.end();
      d.queue.submit([e.finish()]);
      say("size", t.width, t.height, t === to.getCurrentTexture());
    };
    draw();
    await frame();
    await frame();
    draw();
    await frame();
    c.width = 400;
    c.height = 300;
    c.style.width = "200px";
    c.style.height = "150px";
    draw();
    // What a canvas shows after its size is set, after configure() and after unconfigure(), with no new frame.
    const left = [canvas(220, 170, 100, 45), canvas(220, 220, 100, 45), canvas(220, 270, 100, 45)].map((c) => ({ c, to: context(c) }));
    for (const { to } of left) {
      const e = d.createCommandEncoder();
      pass(e, to.getCurrentTexture(), [1, 0, 0, 1]).end();
      d.queue.submit([e.finish()]);
    }
    await frame();
    await frame();
    left[0]!.c.width = 100;
    left[1]!.to.configure({ device: d, format });
    left[2]!.to.unconfigure();
  }

  // A see-through canvas over a box and under another.
  {
    box(330, 170, 100, 150, "rgb(0, 120, 60)");
    const c = canvas(350, 190, 100, 100);
    box(400, 240, 80, 20, "rgb(200, 60, 0)");
    const e = d.createCommandEncoder();
    const p = pass(e, context(c, "premultiplied").getCurrentTexture(), [0.25, 0, 0.25, 0.5]);
    p.setPipeline(colored(1));
    p.setVertexBuffer(0, triangle);
    p.draw(3);
    p.end();
    d.queue.submit([e.finish()]);
  }

  // Images: made from pixels and from a file, drawn in two dimensions, copied into a texture, and a canvas read back.
  {
    const pixels = new ImageData(new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 128, 200, 100, 50, 3]), 2, 2);
    const text = (c: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D, x: number, y: number, w: number, h: number): string => c.getImageData(x, y, w, h).data.join();
    const small = new OffscreenCanvas(2, 2).getContext("2d")!;
    small.putImageData(pixels, 0, 0);
    const file = await small.canvas.convertToBlob();
    const image = await createImageBitmap(file, { premultiplyAlpha: "none", colorSpaceConversion: "none" });
    say("image", file.type, image.width, image.height);
    const big = new OffscreenCanvas(8, 4).getContext("2d")!;
    big.drawImage(image, 1, 0);
    say("drawn", text(big, 0, 0, 3, 2));
    big.imageSmoothingEnabled = false;
    big.drawImage(image, 0, 0, 1, 2, 4, 0, 2, 4);
    say("cut and scaled", text(big, 4, 0, 1, 4), big.canvas.width);
    const turned = await createImageBitmap(pixels, 0, 0, 1, 2, { imageOrientation: "flipY" });
    big.canvas.width = 1;
    big.drawImage(turned, 0, 0);
    say("turned", turned.width, turned.height, text(big, 0, 0, 1, 1));
    turned.close();
    say("closed", turned.width);
    let refused = "";
    try {
      await createImageBitmap(new Blob(["no image"]));
    } catch (e) {
      refused = (e as Error).name;
    }
    say("no image", refused);

    const t = d.createTexture({ size: [2, 2], format: "rgba8unorm", usage: TEXTURE.COPY_DST | TEXTURE.BINDING | TEXTURE.TARGET });
    d.queue.copyExternalImageToTexture({ source: image, flipY: true }, { texture: t }, [2, 2]);
    const module = d.createShaderModule({ code: `
      @group(0) @binding(0) var image: texture_2d<f32>;
      @vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(vec2f(f32(i & 1), f32(i >> 1)) * 4 - 1, 0, 1); }
      @fragment fn fs(@builtin(position) at: vec4f) -> @location(0) vec4f { return vec4f(textureLoad(image, vec2u(at.xy / vec2f(80, 60)), 0).rgb, 1); }` });
    const descriptor = { layout: "auto", vertex: { module }, fragment: { module, targets: [{ format }] } };
    const p0 = await d.createRenderPipelineAsync(descriptor);
    let failed = "";
    try {
      await d.createRenderPipelineAsync({ layout: "auto", vertex: { module, entryPoint: "absent" } });
    } catch (e) {
      failed = (e as Error).name;
    }
    say("no pipeline", failed);
    const c = canvas(490, 170, 80, 60);
    const e = d.createCommandEncoder();
    const p = pass(e, context(c).getCurrentTexture(), [0, 0, 0, 1]);
    p.setPipeline(p0);
    p.setBindGroup(0, d.createBindGroup({ layout: p0.getBindGroupLayout(0), entries: [{ binding: 0, resource: t.createView() }] }));
    p.draw(3);
    p.end();
    d.queue.submit([e.finish()]);
    const like = d.createTexture({ size: c, format: "rgba8unorm", usage: TEXTURE.BINDING });
    say("as large as its canvas", like.width, like.height);
    // Descriptors that are class instances, as rendering engines pool them, read like plain ones.
    const pooled = d.createTexture(new PooledTexture(3, 5));
    say("from an instance", pooled.width, pooled.height);
    const copy = document.createElement("canvas").getContext("2d")!;
    copy.drawImage(c, 0, 0);
    say("read back", text(copy, 79, 59, 2, 2), copy.canvas.toDataURL().slice(0, 30));
  }

  // Errors: a scope takes its own kind, the rest reach the device's handler, and the page goes on.
  {
    const bad = (): void => {
      d.createBuffer({ size: 16, usage: BUFFER.MAP_READ | BUFFER.STORAGE });
    };
    const kind = (e: GpuError | null): string => (e === null ? "nothing" : e.message.length > 0 ? "an error" : "no message");
    d.pushErrorScope("validation");
    bad();
    say("scope", kind(await d.popErrorScope()), uncaptured.length);
    d.pushErrorScope("out-of-memory");
    bad();
    say("other scope", kind(await d.popErrorScope()));
    d.pushErrorScope("validation");
    d.createShaderModule({ code: "not wgsl" });
    const small = d.createBuffer({ size: 16, usage: BUFFER.COPY_DST });
    d.queue.writeBuffer(small, 8, new Uint32Array(4));
    small.destroy();
    say("two errors", kind(await d.popErrorScope()));
    d.pushErrorScope("validation");
    say("no error", kind(await d.popErrorScope()));
    let refused = "";
    try {
      await d.popErrorScope();
    } catch (e) {
      refused = (e as Error).name;
    }
    say("no scope", refused);
    for (let i = 0; i < 50 && uncaptured.length === 0; i++) await frame();
    say("uncaptured", uncaptured.join());
  }
  say("done");
}

main().catch((e: unknown) => say("failed", String(e)));
