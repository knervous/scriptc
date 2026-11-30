// The workloads as React components, element for element the markup of lanes/lui-views.ts.

import { memo, useSyncExternalStore, type ReactElement } from 'react';
import { cooldownText, PANELS, type Chat, type Hotbar, type Panels, type Store } from '../workloads.ts';

/** React component renders, for the harness (production React has no Profiler timings). */
export const reactWork = { renders: 0 };

export function HotbarView({ s }: { s: Hotbar }): ReactElement {
  reactWork.renders++;
  return (
    <div className="workload hotbar">
      {s.slots.map((slot) => {
        const cd = cooldownText(slot, s.now);
        return (
          <button key={slot.id} className={cd === '' ? 'slot' : 'slot cooling'} data-id={String(slot.id)}>
            <span className="label">{slot.label}</span>
            <span className="cd">{cd}</span>
          </button>
        );
      })}
    </div>
  );
}

export function ChatView({ s }: { s: Chat }): ReactElement {
  reactWork.renders++;
  return (
    <ul className="workload chat">
      {s.lines.map((line) => <li key={line.id} className={line.kind} data-id={String(line.id)}>{line.text}</li>)}
    </ul>
  );
}

/** One panel: subscribes to its own value only, so a step redraws the four that changed. */
export const PanelView = memo(function PanelView({ store, id }: { store: Store<Panels>; id: number }): ReactElement {
  const value = useSyncExternalStore((l) => store.subscribe(l), () => store.snapshot.values[id]!);
  reactWork.renders++;
  return (
    <div className="panel" data-id={String(id)}>
      <h3>{`Panel ${id}`}</h3>
      <span className="v">{String(value)}</span>
    </div>
  );
});

export function PanelsView({ store }: { store: Store<Panels> }): ReactElement {
  reactWork.renders++;
  const ids = Array.from({ length: PANELS }, (_, i) => i);
  return <section className="workload panels">{ids.map((id) => <PanelView key={id} store={store} id={id} />)}</section>;
}
