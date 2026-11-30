// The sandbox page: pick a workload and a lane, mount it, step it, watch the counters. `?build=` picks how the lanes
// are built (js, wasm or wasm-stream; lane.ts). The harness (bench/run.mjs) loads the same bundle with #harness and
// drives window.sandbox in a fresh page per lane, build and trial.

import { livePrograms } from '@scriptw/lui';
import { liveIslands } from '@scriptw/lui-react';
import { compiledLane, compiledModule } from './compiled.ts';
import { BUILDS, COMPILED_LANES, LANES, type BuildName, type Lane, type LaneName, type LuiCounters } from './lane.ts';
import { LANE_FACTORIES } from './lanes/index.ts';
import { WORKLOADS, type WorkloadName } from './workloads.ts';

const requested = new URLSearchParams(location.search).get('build');
/** This page's build: every lane it mounts is built this way. */
const build: BuildName = BUILDS.find((b) => b === requested) ?? 'js';
/** The lanes this page's build has. */
const buildLanes: readonly LaneName[] = build === 'js' ? LANES : COMPILED_LANES;

/**
 * The workload's DOM as a digest: tag, class, data-id and text in document order, FNV-1a 32. A LuiHost container
 * (`data-lui-host`, display: contents) is unwrapped, so React-hosted LUI digests like the others.
 */
export function digest(root: Element | null): string {
  if (root === null) return 'none';
  let text = '';
  const walk = (n: Node): void => {
    if (n instanceof Element) {
      const unwrap = n.hasAttribute('data-lui-host');
      if (!unwrap) text += `<${n.localName} ${n.getAttribute('class') ?? ''} ${n.getAttribute('data-id') ?? ''}>`;
      for (const c of n.childNodes) walk(c);
    } else if (n.nodeType === Node.TEXT_NODE) {
      text += n.nodeValue ?? '';
    }
  };
  walk(root);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/** The page's own LUI (the JavaScript lanes'); a compiled lane's programs live in its module. */
const pageLui: LuiCounters = {
  programs: () => livePrograms().length,
  renders: () => livePrograms().reduce((sum, p) => sum + p.renders, 0),
};

/** A lane of this page's build and the LUI counters that see it; a compiled lane's module is loaded first. */
async function makeLane(laneName: LaneName, workload: WorkloadName): Promise<{ lane: Lane; lui: LuiCounters }> {
  if (!buildLanes.includes(laneName)) throw new Error(`sandbox: the ${build} build has no ${laneName} lane (it has ${buildLanes.join(', ')})`);
  if (build === 'js') return { lane: LANE_FACTORIES[laneName](workload), lui: pageLui };
  return compiledLane(build, laneName, workload);
}

const quantile = (values: readonly number[], q: number): number => {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))]!;
};
const summary = (values: readonly number[]) => ({
  mean: values.length === 0 ? 0 : values.reduce((a, b) => a + b, 0) / values.length,
  median: quantile(values, 0.5),
  p95: quantile(values, 0.95),
  max: quantile(values, 1),
});

const nextFrame = (): Promise<void> => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));

export interface MeasureOptions {
  readonly warmup: number;
  readonly steps: number;
  readonly frames: number;
}

/** The stage the lane draws into, the lane, and its LUI counters, between the harness's phases. */
let staged: { root: HTMLElement; lane: Lane; lui: LuiCounters } | null = null;

/** Phase 0: a compiled lane's module, instantiated (once per page; nothing to do for a JavaScript lane). */
async function load(laneName: LaneName): Promise<void> {
  if (!buildLanes.includes(laneName)) throw new Error(`sandbox: the ${build} build has no ${laneName} lane (it has ${buildLanes.join(', ')})`);
  if (build !== 'js') await compiledModule(build, laneName);
}

/** Phase 1: the lane (a compiled one's module loaded, untimed), a stage, and the lane mounted on it; the mount's time. */
async function mount(laneName: LaneName, workload: WorkloadName): Promise<{ build: BuildName; mountMs: number; loadMs: number }> {
  const l0 = performance.now();
  const { lane, lui } = await makeLane(laneName, workload);
  const loadMs = performance.now() - l0;
  const root = document.createElement('div');
  root.id = 'stage';
  document.body.appendChild(root);
  const t0 = performance.now();
  lane.mount(root);
  const mountMs = performance.now() - t0;
  staged = { root, lane, lui };
  return { build, mountMs, loadMs };
}

/** Phase 2: warm up, then the timed steps, then steps paced by frames. */
async function steps(options: MeasureOptions) {
  if (staged === null) throw new Error('sandbox: nothing mounted');
  const { root, lane, lui } = staged;
  for (let i = 0; i < options.warmup; i++) lane.step();
  const observer = new MutationObserver(() => undefined);
  observer.observe(root, { subtree: true, childList: true, attributes: true, characterData: true });
  observer.takeRecords();
  const sync: number[] = [];
  const layout: number[] = [];
  let mutations = 0;
  const reactBefore = lane.reactRenders();
  const luiBefore = lui.renders();
  for (let i = 0; i < options.steps; i++) {
    const t0 = performance.now();
    lane.step();
    const t1 = performance.now();
    // Style and layout, forced now, so their cost is counted against the step that caused them.
    void root.getBoundingClientRect();
    void document.body.offsetHeight;
    layout.push(performance.now() - t0);
    sync.push(t1 - t0);
    mutations += observer.takeRecords().length;
  }
  const reactRenders = lane.reactRenders() - reactBefore;
  const luiRenderCount = lui.renders() - luiBefore;
  const frame: number[] = [];
  for (let i = 0; i < options.frames; i++) {
    const t0 = performance.now();
    lane.step();
    await nextFrame();
    frame.push(performance.now() - t0);
  }
  observer.disconnect();
  return {
    syncMs: summary(sync),
    layoutMs: summary(layout),
    frameMs: summary(frame),
    perStep: {
      mutations: mutations / options.steps,
      reactRenders: reactRenders / options.steps,
      luiRenders: luiRenderCount / options.steps,
    },
    domNodes: root.getElementsByTagName('*').length,
    digest: digest(root.querySelector('.workload')),
  };
}

/** Phase 3: unmount; what is left behind. */
async function unmount() {
  if (staged === null) throw new Error('sandbox: nothing mounted');
  const { root, lane, lui } = staged;
  lane.unmount();
  await nextFrame();
  await nextFrame();
  const left = { elements: root.getElementsByTagName('*').length, luiPrograms: lui.programs(), reactIslands: liveIslands() };
  root.remove();
  staged = null;
  return left;
}

declare global {
  interface Window {
    sandbox?: {
      build: BuildName;
      lanes: readonly LaneName[];
      workloads: readonly WorkloadName[];
      load: typeof load;
      mount: typeof mount;
      steps: typeof steps;
      unmount: typeof unmount;
      digest: typeof digest;
    };
  }
}

window.sandbox = { build, lanes: buildLanes, workloads: WORKLOADS, load, mount, steps, unmount, digest };

// ---- the interactive page (not under the harness) ----------------------------------------------------------------

function ui(): void {
  const bar = document.createElement('div');
  bar.className = 'controls';
  const pick = <T extends string>(label: string, options: readonly T[]): HTMLSelectElement => {
    const select = document.createElement('select');
    select.setAttribute('aria-label', label);
    for (const o of options) select.add(new Option(o, o));
    bar.appendChild(select);
    return select;
  };
  // The build is the page's: changing it reloads the page with the new ?build=.
  const buildSelect = pick('Build', BUILDS);
  buildSelect.value = build;
  buildSelect.addEventListener('change', () => {
    const url = new URL(location.href);
    url.searchParams.set('build', buildSelect.value);
    location.href = url.toString();
  });
  const workloadSelect = pick('Workload', WORKLOADS);
  const laneSelect = pick('Lane', buildLanes);
  const status = document.createElement('output');
  const button = (label: string, run: () => void | Promise<void>): void => {
    const b = document.createElement('button');
    b.textContent = label;
    b.addEventListener('click', () => void run());
    bar.appendChild(b);
  };
  let current: { lane: Lane; lui: LuiCounters } | null = null;
  let stage: HTMLElement | null = null;
  let stepped = 0;
  const show = (text: string) => {
    status.textContent = text;
  };
  const counts = (): string => `LUI programs ${current?.lui.programs() ?? pageLui.programs()} · islands ${liveIslands()}`;
  const stop = () => {
    current?.lane.unmount();
    stage?.remove();
    stage = null;
  };
  button('Mount', async () => {
    stop();
    current = null;
    const laneName = buildLanes.find((l) => l === laneSelect.value) ?? 'lui';
    const workload = WORKLOADS.find((w) => w === workloadSelect.value) ?? 'hotbar';
    const l0 = performance.now();
    let made: { lane: Lane; lui: LuiCounters };
    try {
      made = await makeLane(laneName, workload);
    } catch (e) {
      show(`${build}: ${String(e)}`);
      return;
    }
    const loadText = build === 'js' ? '' : ` · module ready in ${(performance.now() - l0).toFixed(0)} ms`;
    stage = document.createElement('div');
    stage.id = 'stage';
    document.body.appendChild(stage);
    const t0 = performance.now();
    try {
      made.lane.mount(stage);
    } catch (e) {
      show(`${build}: mount failed: ${String(e)}`);
      return;
    }
    current = made;
    stepped = 0;
    show(`${build} ${laneName}: mounted in ${(performance.now() - t0).toFixed(2)} ms${loadText}`);
  });
  button('Step', () => {
    if (current === null) return;
    const t0 = performance.now();
    current.lane.step();
    stepped++;
    show(`step ${stepped}: ${(performance.now() - t0).toFixed(3)} ms · digest ${digest(stage?.querySelector('.workload') ?? null)}`);
  });
  button('Run 300', async () => {
    if (current === null) return;
    const lane = current.lane;
    const times: number[] = [];
    for (let i = 0; i < 300; i++) {
      const t0 = performance.now();
      lane.step();
      times.push(performance.now() - t0);
      stepped++;
      if (i % 20 === 0) await nextFrame();
    }
    const s = summary(times);
    show(`300 steps: median ${s.median.toFixed(3)} ms, p95 ${s.p95.toFixed(3)} ms · ${counts()}`);
  });
  button('Unmount', () => {
    stop();
    show(`unmounted · ${counts()}`);
  });
  bar.appendChild(status);
  document.body.prepend(bar);
}

if (location.hash !== '#harness') ui();
