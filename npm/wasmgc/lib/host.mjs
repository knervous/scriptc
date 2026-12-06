// The loader for a module scriptw built: instantiate it with its host imports and run it, in a web page or under Node.
// Import it as `scriptw/host`. It has no Node-only dependencies.
export {
  instantiateWasmGc,
  instantiateLinked,
  startWasmGcThreads,
  loadWasmGc,
  chooseVariant,
  detectCapabilities,
  requiredCapabilities,
  deploymentCapabilities,
  requireDeploymentCapabilities,
  createTaskRing,
  runTaskConsumer,
  taskRingBytes,
  STATUS_CANCELLED,
  STATUS_STALE,
  STATUS_FAILED,
  RING_FULL,
  RING_STOPPED,
  RING_BAD_PUBLISH,
} from "../packages/compiler/dist/backend/wasmgc/host.js";
// The kernel lane (scriptw/kernel): serves a build's .kernels.wgsl and .kernels.json on a WebGPU device.
export { createKernelHost } from "../packages/compiler/dist/backend/wgsl/kernel-host.js";
