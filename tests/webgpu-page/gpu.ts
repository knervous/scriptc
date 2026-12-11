// The parts of WebGPU the page uses, as interfaces of the program's own (in a native page program each one is a compiled
// record over the page's object, not the page's type).
export type Desc = Record<string, unknown>;
export interface Buffer { readonly size: number; readonly mapState: string; mapAsync(mode: number): Promise<void>; getMappedRange(): ArrayBuffer; unmap(): void; destroy(): void }
export interface View { readonly label: string }
export interface Texture { readonly width: number; readonly height: number; createView(d?: Desc): View; destroy(): void }
export interface Pipeline { getBindGroupLayout(i: number): object }
export interface Bundle { readonly label: string }
export interface Draws {
  setPipeline(p: Pipeline): void; setBindGroup(i: number, g: object): void; setVertexBuffer(i: number, b: Buffer, offset?: number): void; setIndexBuffer(b: Buffer, format: string): void;
  draw(vertices: number, instances?: number): void; drawIndexed(indices: number, instances?: number): void;
}
export interface Pass extends Draws { setViewport(x: number, y: number, w: number, h: number, near: number, far: number): void; setScissorRect(x: number, y: number, w: number, h: number): void; executeBundles(b: Bundle[]): void; end(): void }
export interface BundleEncoder extends Draws { finish(): Bundle }
export interface ComputePass { setPipeline(p: Pipeline): void; setBindGroup(i: number, g: object): void; dispatchWorkgroups(x: number): void; end(): void }
export interface Encoder { beginRenderPass(d: Desc): Pass; beginComputePass(): ComputePass; copyBufferToBuffer(a: Buffer, ao: number, b: Buffer, bo: number, n: number): void; finish(): object }
export interface Queue { submit(c: object[]): void; writeBuffer(b: Buffer, offset: number, data: Uint8Array | Float32Array | Uint32Array): void; writeTexture(to: Desc, data: Uint8Array, layout: Desc, size: number[]): void; copyExternalImageToTexture(from: Desc, to: Desc, size: number[]): void; onSubmittedWorkDone(): Promise<void> }
export interface GpuError { readonly message: string }
export interface Device {
  readonly queue: Queue;
  onuncapturederror: ((e: { readonly error: GpuError }) => void) | null;
  createBuffer(d: Desc): Buffer; createTexture(d: Desc | object): Texture; createSampler(d?: Desc): object; createBindGroup(d: Desc): object; createShaderModule(d: { code: string }): object;
  createRenderPipeline(d: Desc): Pipeline; createRenderPipelineAsync(d: Desc): Promise<Pipeline>; createComputePipeline(d: Desc): Pipeline; createCommandEncoder(): Encoder; createRenderBundleEncoder(d: Desc): BundleEncoder;
  pushErrorScope(filter: string): void; popErrorScope(): Promise<GpuError | null>;
}
export interface Adapter { requestDevice(): Promise<Device> }
export interface Gpu { requestAdapter(): Promise<Adapter | null>; getPreferredCanvasFormat(): string }
export interface Context { configure(d: Desc): void; unconfigure(): void; getCurrentTexture(): Texture }
