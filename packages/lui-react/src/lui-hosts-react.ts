// LUI hosting React: a LUI view element that owns a React root. The element is LUI's (its place and attributes); its
// children are React's (the vnode has none, so LUI never patches inside it). The root is created once the element is in
// the document (onMount), re-rendered on every patch of the element, and unmounted when the element leaves. React
// renders synchronously (flushSync) inside LUI's commit, so the page is whole when LUI's flush returns, as LUI's own DOM
// is. (An island inside a LUI widget that React itself hosts is patched from within React's commit, where React defers
// the flush and warns: avoid that nesting.)
//
// Use it for a large, self-contained surface (an editor, an inspector), not per cell: every island is a React root.

import type { ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { h, type VElement } from '@scriptw/lui';

/** An island's element state: its newest render (kept while it waits to mount) and, once mounted, its React root. */
class Island {
  root: Root | null = null;
  constructor(public render: () => ReactNode) {}
}

const islands = new Map<Element, Island>();

/**
 * A React subtree as a LUI child: `render` runs on mount and on every patch of the element. An island patched before
 * its element reaches the document mounts with the newest render, not the one it was created with.
 */
export function reactIsland(render: () => ReactNode, key: string | number | null = null, className = ''): VElement {
  return h('div', {
    class: className === '' ? undefined : className,
    attrs: [{ name: 'data-react-island', value: '' }],
    ref: (element) => {
      islands.set(element, new Island(render));
    },
    onMount: (element) => {
      const island = islands.get(element);
      if (island === undefined || island.root !== null) return;
      const root = createRoot(element);
      island.root = root;
      flushSync(() => root.render(island.render()));
    },
    onPatch: (element) => {
      const island = islands.get(element);
      if (island === undefined) return;
      island.render = render;
      const root = island.root;
      if (root !== null) flushSync(() => root.render(render()));
    },
    onRemove: (element) => {
      const root = islands.get(element)?.root ?? null;
      islands.delete(element);
      // React does not allow unmounting during its own render, and LUI may be inside one (a React-hosted LUI widget).
      if (root !== null) queueMicrotask(() => root.unmount());
    },
  }, null, key);
}

/** How many React roots islands hold right now (tests, leak checks). */
export const liveIslands = (): number => [...islands.values()].filter((island) => island.root !== null).length;
