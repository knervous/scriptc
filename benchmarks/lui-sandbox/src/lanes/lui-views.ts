// The workloads as LUI views (h(), not JSX: this package's TSX is React's, and the compiled builds build views with h).
// The markup matches lanes/react-views.tsx element for element, so the lanes' digests agree.

import { h, type VElement } from '@scriptw/lui';
import { cooldownText, type Chat, type Hotbar, type Line, type Slot } from '../workloads.ts';

export function hotbarView(s: Hotbar): VElement {
  return h('div', { class: 'workload hotbar' }, s.slots.map((slot: Slot) => {
    const cd = cooldownText(slot, s.now);
    return h('button', { class: cd === '' ? 'slot' : 'slot cooling', 'data-id': String(slot.id) }, [
      h('span', { class: 'label' }, slot.label),
      h('span', { class: 'cd' }, cd),
    ], slot.id);
  }));
}

export function chatView(s: Chat): VElement {
  return h('ul', { class: 'workload chat' }, s.lines.map((line: Line) => h('li', { class: line.kind, 'data-id': String(line.id) }, line.text, line.id)));
}

/** One panel's contents (the panel element itself is its host). */
export function panelBody(id: number, value: number): VElement[] {
  return [h('h3', null, `Panel ${id}`), h('span', { class: 'v' }, String(value))];
}
