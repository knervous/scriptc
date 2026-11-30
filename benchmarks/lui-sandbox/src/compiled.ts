// The compiled builds' lanes: the module bench/build-wasm.mjs made for a lane, instantiated once per page through the
// host of the compiler that built it (packages/compiler/dist, served at /c/), and wrapped as a Lane.
//
// - wasm: instantiateWasmGc; every DOM operation the module makes is a host call.
// - wasm-stream: instantiateLinked with the DOM bridge from @scriptw/lui/dom-host as the module's `host:dom` imports;
//   the module writes its DOM operations into its memory and the page replays them once per commit.

import { createDomHost } from '@scriptw/lui/dom-host';
import type { BuildName, Lane, LaneName, LuiCounters } from './lane.ts';
import type { WorkloadName } from './workloads.ts';

/** What a compiled lane's module exports (bench/build-wasm.mjs, its generated entry). */
interface CompiledExports {
  /** Mounts the lane into the element with id `rootId`: 1 when mounted. */
  mount(rootId: string, workload: string): number;
  step(): void;
  unmount(): void;
  /** The module's live LUI programs, and their renders so far. */
  programs(): number;
  renders(): number;
}

/** The parts of the compiler's host.js the page uses (loaded at run time from /c/, so typed here). */
interface Instantiated {
  instance: WebAssembly.Instance;
  main(): Promise<unknown>;
}
interface Host {
  instantiateWasmGc(bytes: Uint8Array, options: { error: (...args: unknown[]) => void }): Promise<Instantiated>;
  instantiateLinked(bytes: Uint8Array, namespaces: { '': { error: (...args: unknown[]) => void } }, imports: WebAssembly.Imports): Promise<{
    instance: WebAssembly.Instance;
    modules: { '': { main(): Promise<unknown> } };
  }>;
}

/** The host of the compiler that built the modules (a string, so neither TypeScript nor the bundler resolves it). */
const HOST_URL: string = '/c/backend/wasmgc/host.js';
const error = (...args: unknown[]): void => console.error(...args);

async function instantiate(build: BuildName, lane: LaneName): Promise<CompiledExports> {
  const host = (await import(HOST_URL)) as Host;
  const url = `/wasm/${build}/${lane}.wasm`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`no ${url}: run node benchmarks/lui-sandbox/bench/build-wasm.mjs`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (build === 'wasm-stream') {
    let memory: WebAssembly.Memory | undefined;
    const dom = createDomHost({ memory: () => memory });
    const linked = await host.instantiateLinked(bytes, { '': { error } }, dom.imports);
    memory = linked.instance.exports['memory'] as WebAssembly.Memory;
    await linked.modules[''].main();
    return linked.instance.exports as unknown as CompiledExports;
  }
  const m = await host.instantiateWasmGc(bytes, { error });
  await m.main();
  return m.instance.exports as unknown as CompiledExports;
}

const loaded = new Map<string, Promise<CompiledExports>>();

/** A lane's module for `build`, instantiated on first use and kept for the page's life (mount and unmount reuse it). */
export function compiledModule(build: BuildName, lane: LaneName): Promise<CompiledExports> {
  const key = `${build}/${lane}`;
  let module = loaded.get(key);
  if (module === undefined) {
    module = instantiate(build, lane);
    loaded.set(key, module);
  }
  return module;
}

/** A compiled lane as a Lane (mounting into the stage by its id), with the LUI counters of its own module. */
export async function compiledLane(build: BuildName, laneName: LaneName, workload: WorkloadName): Promise<{ lane: Lane; lui: LuiCounters }> {
  const ex = await compiledModule(build, laneName);
  const lane: Lane = {
    mount: (root) => {
      if (root.id === '') root.id = 'stage';
      if (ex.mount(root.id, workload) !== 1) throw new Error(`the ${build} ${laneName} lane did not mount`);
    },
    step: () => ex.step(),
    unmount: () => ex.unmount(),
    reactRenders: () => 0,
  };
  return { lane, lui: { programs: () => ex.programs(), renders: () => ex.renders() } };
}
