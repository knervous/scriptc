// Adapter scenarios, run in a real browser by adapter.test.ts. Each returns plain data.

import { StrictMode, useEffect, useLayoutEffect, useState, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync as reactFlushSync } from 'react-dom';
import { flushSync, h, Program, type ProgramSpec } from '@scriptw/lui';
import { liveIslands, LuiHost, luiWidget, reactIsland, settle } from '../src/index.ts';

/** Counters the scenarios read. */
const live = { subs: 0, mounts: 0, reactRenders: 0, islandEffects: 0 };

interface CounterProps {
  readonly label: string;
  readonly onPick: (count: number) => void;
}
interface CounterModel {
  readonly props: CounterProps;
  readonly count: number;
}
type CounterMsg = { readonly kind: 'props'; readonly props: CounterProps } | { readonly kind: 'bump' };

/** A small LUI panel: a label from its inputs, a count of its own, and an output event. */
const counterSpec = (props: CounterProps): ProgramSpec<CounterModel, CounterMsg> => {
  live.mounts++;
  return {
    init: settle({ props, count: 0 }),
    update: (msg, m) => settle(msg.kind === 'props' ? { ...m, props: msg.props } : { ...m, count: m.count + 1 }),
    view: (m, send) => h('div', { class: 'counter' }, [
      h('span', { class: 'label' }, m.props.label),
      h('button', { class: 'bump', onClick: () => send({ kind: 'bump' }) }, String(m.count)),
      h('button', { class: 'pick', onClick: () => m.props.onPick(m.count) }, 'pick'),
    ]),
    subscriptions: () => [{ key: 'probe', start: () => {
      live.subs++;
      return () => { live.subs--; };
    } }],
  };
};
const counter = luiWidget<CounterProps, CounterModel, CounterMsg>(counterSpec, (props) => ({ kind: 'props', props }));

const container = (): HTMLElement => {
  const e = document.createElement('div');
  document.body.appendChild(e);
  return e;
};

const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 20));

const scenarios: Record<string, () => Promise<unknown>> = {
  /** Strict Mode mounts, unmounts and mounts again: one live widget after, inputs flow, outputs use the latest callback. */
  async reactHostsLui() {
    const picks: string[] = [];
    let setLabel: (label: string) => void = () => undefined;
    function App(): ReactElement {
      live.reactRenders++;
      const [label, set] = useState('first');
      setLabel = set;
      return <LuiHost mount={counter} props={{ label, onPick: (count) => picks.push(`${label}:${count}`) }} />;
    }
    const host = container();
    const root = createRoot(host);
    reactFlushSync(() => root.render(<StrictMode><App /></StrictMode>));
    await tick();
    const afterMount = { subs: live.subs, text: host.querySelector('.label')?.textContent };
    reactFlushSync(() => setLabel('second'));
    await tick();
    const label = host.querySelector('.label')?.textContent;
    const rendersBefore = live.reactRenders;
    (host.querySelector('.bump') as HTMLElement).click();
    (host.querySelector('.bump') as HTMLElement).click();
    await tick();
    const count = host.querySelector('.bump')?.textContent;
    (host.querySelector('.pick') as HTMLElement).click();
    const reactRendersFromLui = live.reactRenders - rendersBefore;
    reactFlushSync(() => root.unmount());
    await tick();
    return { afterMount, label, count, picks, reactRendersFromLui, subsAfterUnmount: live.subs, children: host.childNodes.length };
  },

  /** A new props object with the same identity of mount never remounts; a key change does. */
  async remountOnlyOnKey() {
    let setKey: (k: string) => void = () => undefined;
    let setLabel: (l: string) => void = () => undefined;
    const onPick = () => undefined;
    function App(): ReactElement {
      const [key, k] = useState('a');
      const [label, l] = useState('x');
      setKey = k;
      setLabel = l;
      return <LuiHost key={key} mount={counter} props={{ label, onPick }} />;
    }
    const root = createRoot(container());
    reactFlushSync(() => root.render(<App />));
    const start = live.mounts;
    reactFlushSync(() => setLabel('y'));
    reactFlushSync(() => setLabel('z'));
    const afterProps = live.mounts - start;
    reactFlushSync(() => setKey('b'));
    const afterKey = live.mounts - start;
    const subs = live.subs;
    reactFlushSync(() => root.unmount());
    return { afterProps, afterKey, subs, subsAfter: live.subs };
  },

  /** A parent's layout effect pressing the widget right after an update sees the new inputs (callback and label). */
  async layoutEffectFreshness() {
    const picks: string[] = [];
    let setLabel: (label: string) => void = () => undefined;
    function App(): ReactElement {
      const [label, set] = useState('first');
      setLabel = set;
      useLayoutEffect(() => {
        if (label === 'second') (document.querySelector('.pick') as HTMLElement | null)?.click();
      }, [label]);
      return <LuiHost mount={counter} props={{ label, onPick: () => picks.push(label) }} />;
    }
    const root = createRoot(container());
    reactFlushSync(() => root.render(<App />));
    reactFlushSync(() => setLabel('second'));
    reactFlushSync(() => root.unmount());
    return { picks };
  },

  /** An island created and patched while detached mounts with the newest render once connected. */
  async detachedIsland() {
    const element = document.createElement('div');
    const p = new Program<string, string>({ init: settle('first'), update: (msg) => settle(msg),
      view: (m) => h('section', null, reactIsland(() => <i className="detached">{m}</i>, 'stable')) }, element);
    p.send('latest');
    p.flush();
    const beforeConnect = liveIslands();
    document.body.appendChild(element);
    // A later commit mounts what has reached the document since (a view and patch of the same model).
    p.refresh();
    p.flush();
    await tick();
    const rendered = element.querySelector('.detached')?.textContent;
    p.dispose();
    await tick();
    return { beforeConnect, rendered, after: liveIslands() };
  },

  /** An island removed before its element ever connected never creates a React root. */
  async islandRemovedBeforeConnect() {
    const element = document.createElement('div');
    const p = new Program<boolean, boolean>({ init: settle(true), update: (msg) => settle(msg),
      view: (show) => h('section', null, show ? reactIsland(() => <i>never</i>, 'gone') : null) }, element);
    p.send(false);
    p.flush();
    document.body.appendChild(element);
    p.refresh();
    p.flush();
    await tick();
    const result = { islands: liveIslands(), text: element.textContent };
    p.dispose();
    return result;
  },

  /** LUI hosting a React island: rendered once in the document, re-rendered on patch, unmounted with its element. */
  async luiHostsReact() {
    function Island({ n }: { n: number }): ReactElement {
      return <em className="island">react {n}</em>;
    }
    function Effects(): null {
      // An effect React runs once mounted and cleans up on unmount.
      useStateEffect();
      return null;
    }
    const root = container();
    const p = new Program<number, number>({
      init: settle(1),
      update: (msg) => settle(msg),
      view: (n) => h('section', null, n > 0 ? reactIsland(() => <><Island n={n} /><Effects /></>, 'island') : null),
    }, root);
    await tick();
    const first = root.querySelector('.island')?.textContent;
    p.send(2);
    flushSync();
    await tick();
    const second = root.querySelector('.island')?.textContent;
    const effectsWhileMounted = live.islandEffects;
    p.send(0);
    flushSync();
    await tick();
    const after = { islands: liveIslands(), text: root.textContent, effects: live.islandEffects };
    p.dispose();
    return { first, second, effectsWhileMounted, after };
  },
};

function useStateEffect(): void {
  useEffect(() => {
    live.islandEffects++;
    return () => { live.islandEffects--; };
  }, []);
}

export const names = Object.keys(scenarios);
export function run(name: string): Promise<unknown> {
  return scenarios[name]!();
}
