// React hosting LUI: a React shell reads the store and hands the snapshot to a LUI widget through LuiHost
// (@scriptw/lui-react). The panels are 40 React components, each hosting a one-panel LUI widget: the adapter's cost at
// its most fine-grained, which its README advises against for real tools.

import { memo, useSyncExternalStore, type ReactElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { h } from '@scriptw/lui';
import { LuiHost, luiWidget, settle } from '@scriptw/lui-react';
import type { Lane } from '../lane.ts';
import { chatStore, hotbarStore, panelsStore, PANELS, type Chat, type Hotbar, type Panels, type Store, type WorkloadName } from '../workloads.ts';
import { chatView, hotbarView, panelBody } from './lui-views.ts';
import { useStore } from './react.tsx';
import { reactWork } from './react-views.tsx';

const CONTENTS = { display: 'contents' } as const;

const hotbarWidget = luiWidget<Hotbar, Hotbar, Hotbar>((s) => ({ init: settle(s), update: (msg) => settle(msg), view: hotbarView }), (s) => s);
const chatWidget = luiWidget<Chat, Chat, Chat>((s) => ({ init: settle(s), update: (msg) => settle(msg), view: chatView }), (s) => s);

interface PanelProps {
  readonly id: number;
  readonly value: number;
}
const panelWidget = luiWidget<PanelProps, PanelProps, PanelProps>((p) => ({
  init: settle(p),
  update: (msg) => settle(msg),
  view: (m) => h('div', { class: 'panel', 'data-id': String(m.id) }, panelBody(m.id, m.value)),
}), (p) => p);

const PanelHost = memo(function PanelHost({ store, id }: { store: Store<Panels>; id: number }): ReactElement {
  const value = useSyncExternalStore((l) => store.subscribe(l), () => store.snapshot.values[id]!);
  reactWork.renders++;
  return <LuiHost mount={panelWidget} props={{ id, value }} style={CONTENTS} />;
});

export function reactHostsLuiLane(workload: WorkloadName): Lane {
  let root: Root | null = null;
  let stepStore: () => void;
  let App: () => ReactElement;
  if (workload === 'hotbar') {
    const { store, step } = hotbarStore();
    stepStore = step;
    App = function Shell() {
      const s = useStore(store);
      reactWork.renders++;
      return <div className="lane"><LuiHost mount={hotbarWidget} props={s} style={CONTENTS} /></div>;
    };
  } else if (workload === 'chat') {
    const { store, step } = chatStore();
    stepStore = step;
    App = function Shell() {
      const s = useStore(store);
      reactWork.renders++;
      return <div className="lane"><LuiHost mount={chatWidget} props={s} style={CONTENTS} /></div>;
    };
  } else {
    const { store, step } = panelsStore();
    stepStore = step;
    const ids = Array.from({ length: PANELS }, (_, i) => i);
    App = function Shell() {
      reactWork.renders++;
      return <div className="lane"><section className="workload panels">{ids.map((id) => <PanelHost key={id} store={store} id={id} />)}</section></div>;
    };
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
