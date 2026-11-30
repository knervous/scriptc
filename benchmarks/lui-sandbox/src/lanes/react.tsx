// React drawing the workloads: the hotbar and chat read the store with useSyncExternalStore; the panels are 40
// memoised components, each subscribed to its own value.

import { useSyncExternalStore, type ReactElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import type { Lane } from '../lane.ts';
import { chatStore, hotbarStore, panelsStore, type Store, type WorkloadName } from '../workloads.ts';
import { ChatView, HotbarView, PanelsView, reactWork } from './react-views.tsx';

export const useStore = <S,>(store: Store<S>): S => useSyncExternalStore((l) => store.subscribe(l), () => store.snapshot);

export function reactLane(workload: WorkloadName): Lane {
  let root: Root | null = null;
  let stepStore: () => void;
  let App: () => ReactElement;
  if (workload === 'hotbar') {
    const { store, step } = hotbarStore();
    stepStore = step;
    App = () => <div className="lane"><HotbarView s={useStore(store)} /></div>;
  } else if (workload === 'chat') {
    const { store, step } = chatStore();
    stepStore = step;
    App = () => <div className="lane"><ChatView s={useStore(store)} /></div>;
  } else {
    const { store, step } = panelsStore();
    stepStore = step;
    App = () => <div className="lane"><PanelsView store={store} /></div>;
  }
  const start = reactWork.renders;
  return {
    mount: (el) => {
      root = createRoot(el);
      flushSync(() => root?.render(<App />));
    },
    step: () => flushSync(() => stepStore()),
    unmount: () => {
      flushSync(() => root?.unmount());
      root = null;
    },
    reactRenders: () => reactWork.renders - start,
  };
}
