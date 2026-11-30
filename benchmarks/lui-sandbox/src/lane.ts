// A lane: one way of drawing a workload. The harness mounts it, steps it (each step commits synchronously, so the DOM
// is current when step returns), reads its counters, and unmounts it. Every lane draws the workload into an element
// with class "workload"; its DOM digest must match the other lanes' (and the other builds').

import type { WorkloadName } from './workloads.ts';

export interface Lane {
  mount(root: HTMLElement): void;
  /** Advances the workload one step and commits it. */
  step(): void;
  unmount(): void;
  /** React component renders so far (0 for a lane without React). Counted in the components: a production React
   *  build reports no Profiler timings. */
  reactRenders(): number;
}

export type LaneName = 'lui' | 'react' | 'react-hosts-lui' | 'lui-idle-island' | 'lui-active-island';
export const LANES: readonly LaneName[] = ['lui', 'react', 'react-hosts-lui', 'lui-idle-island', 'lui-active-island'];

export type LaneFactory = (workload: WorkloadName) => Lane;

/**
 * How a lane is built:
 * - js: the page bundle (esbuild), every lane;
 * - wasm: the lane and LUI compiled to WasmGC by scriptw (browser, native dyn), each DOM operation a host call;
 * - wasm-stream: the same, with LUI's `dom-stream` DOM module: DOM operations are written into the module's memory and
 *   the page replays them once per commit (the bridge from `@scriptw/lui/dom-host`).
 */
export type BuildName = 'js' | 'wasm' | 'wasm-stream';
export const BUILDS: readonly BuildName[] = ['js', 'wasm', 'wasm-stream'];
/** The lanes a compiled build has a module for (bench/build-wasm.mjs). The others are React lanes: JavaScript only. */
export const COMPILED_LANES: readonly LaneName[] = ['lui'];

/** LUI's live programs and their renders so far: the page's LUI for a JavaScript lane, the module's own for a compiled one. */
export interface LuiCounters {
  programs(): number;
  renders(): number;
}
