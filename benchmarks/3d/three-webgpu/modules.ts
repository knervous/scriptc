// three.js's WebGPU build as the page's npm module, for the WasmGC build that leaves it as JavaScript.
import * as THREE from "three/webgpu";

export const modules = { "three/webgpu": THREE };
