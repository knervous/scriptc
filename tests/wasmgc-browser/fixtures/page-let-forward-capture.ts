// @native-only: the fake DOM's objects reach typed code as page values only under native dyn
// A `let` holding a page value, declared below a function that reads it (a UI renderer: `instrumentFrame`
// reads `queue`, a `DrawableQueue | undefined` declared later): undefined until assigned, then the page object; a call
// before the declaration runs is a ReferenceError, as in JavaScript. Same output as Node.
import { makeElement } from "./page-interface-extends-dom-helper.js";
const h: any = globalThis;
const dom = h.auditDom();
function createRenderer(early: boolean) {
  function frame(): string {
    if (!queue) return "no queue";
    return "queue " + (queue as unknown as { label: string }).label;
  }
  if (early) frame();
  let queue: HTMLElement | undefined;
  const before = frame();
  queue = makeElement(dom.doc, "gpu-queue");
  return [before, frame()].join(" / ");
}
console.log(createRenderer(false));
try { createRenderer(true); } catch (error) { console.log((error as Error).name); }
