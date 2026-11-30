// LUI drawing the workloads: one program for the hotbar or the chat; for the panels a parent program hosting 40
// embedded programs, each listening to its own value. `extra` adds a child beside the workload (a React island, in
// the island lanes); `extraLive` makes the panels' parent follow the store so that child sees every step.
//
// The compiled builds (bench/build-wasm.mjs) compile this file and LUI as they are, with no extra child.
//
// Each panel is an embedded program in its host element (`Embedded.host()`): it starts as the element mounts and
// stops as the element leaves, so unmounting the parent stops every panel.

import { contents, Embedded, flushSync, h, only, program, type Mounted, type VElement } from '@scriptw/lui';
import type { Lane } from '../lane.ts';
import { chatStore, hotbarStore, panelsStore, PANELS, type Chat, type Hotbar, type Panels, type Store, type WorkloadName } from '../workloads.ts';
import { chatView, hotbarView, panelBody } from './lui-views.ts';

/** A child drawn beside the workload from a one-number summary of it, or none. */
export type Extra = ((summary: number) => VElement) | null;

/** A store as a LUI subscription: the snapshot, as a message, on every change. */
const follow = <S, M>(store: Store<S>, key: string, toMsg: (s: S) => M) => ({
  key,
  start: (send: (msg: M) => void) => store.subscribe(() => send(toMsg(store.snapshot))),
});

const coolingCount = (s: Hotbar): number => s.slots.filter((slot) => slot.readyAt > s.now).length;
const lastLine = (s: Chat): number => s.lines[s.lines.length - 1]?.id ?? 0;
const total = (s: Panels): number => s.values.reduce((a, b) => a + b, 0);

export function luiLane(workload: WorkloadName, extra: Extra = null, extraLive = false): Lane {
  let app: Mounted | null = null;
  let stepStore: () => void = () => undefined;
  let mountIn: (root: HTMLElement) => Mounted;
  const withExtra = (view: VElement, summary: number): VElement => h('div', { class: 'lane' }, [view, extra === null ? null : extra(summary)]);

  if (workload === 'hotbar') {
    const { store, step } = hotbarStore();
    stepStore = step;
    mountIn = (root) => program<Hotbar, Hotbar>({
      init: only(store.snapshot), update: (msg) => only(msg),
      view: (m) => withExtra(hotbarView(m), coolingCount(m)),
      subscriptions: () => [follow(store, 'store', (s) => s)],
    }, root);
  } else if (workload === 'chat') {
    const { store, step } = chatStore();
    stepStore = step;
    mountIn = (root) => program<Chat, Chat>({
      init: only(store.snapshot), update: (msg) => only(msg),
      view: (m) => withExtra(chatView(m), lastLine(m)),
      subscriptions: () => [follow(store, 'store', (s) => s)],
    }, root);
  } else {
    const { store, step } = panelsStore();
    stepStore = step;
    const panels = Array.from({ length: PANELS }, (_, id) => new Embedded<number, number>(() => ({
      init: only(store.snapshot.values[id]!),
      // The same value returns the same model: no view, no patch.
      update: (msg, m) => (msg === m ? only(m) : only(msg)),
      view: (m) => contents(panelBody(id, m)),
      subscriptions: () => [follow(store, `panel:${id}`, (s) => s.values[id]!)],
    }), `panel${id}`));
    mountIn = (root) => program<number, number>({
      init: only(total(store.snapshot)), update: (msg) => only(msg),
      view: (sum) => withExtra(h('section', { class: 'workload panels' }, panels.map((panel, id) =>
        h('div', { class: 'panel', 'data-id': String(id), ...panel.host() }, null, id))), sum),
      subscriptions: () => (extraLive ? [follow(store, 'store', total)] : []),
    }, root);
  }

  return {
    mount: (root) => {
      app = mountIn(root);
    },
    step: () => {
      stepStore();
      flushSync();
    },
    unmount: () => {
      app?.dispose();
      app = null;
    },
    reactRenders: () => 0,
  };
}
