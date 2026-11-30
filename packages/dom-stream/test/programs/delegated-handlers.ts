// Delegated handlers with empty slots: a node with a handler for one delegated type and none for another, and a handler
// removed with setHandler(node, type, null). Each dispatch bubbles from the target to the document (dom.ts bubble).
import { adoptNode, bubble, delegate, delegatedType, flushDom, page, setHandler, type DomDocument, type DomNode } from "dom-stream/dom";

const log: string[] = [];

function fire(n: DomNode, type: string): void {
  page(n).dispatchEvent(new Event(type, { bubbles: true }));
  flushDom();
}

export function run(): string {
  const doc = adoptNode(document) as DomDocument;
  const body = adoptNode(document.body);
  const outer = doc.createElement("div"), inner = doc.createElement("span");
  outer.appendChild(inner);
  body.appendChild(outer);
  const ta = delegatedType("ta"), tb = delegatedType("tb");
  delegate(doc, "ta", (target: DomNode | null, event: Event): void => bubble(target, doc, ta, event));
  delegate(doc, "tb", (target: DomNode | null, event: Event): void => bubble(target, doc, tb, event));
  setHandler(outer, ta, (): void => { log.push("outer ta"); });
  setHandler(outer, tb, (): void => { log.push("outer tb"); });
  // inner has a handler for tb only: its ta slot is empty.
  setHandler(inner, tb, (): void => { log.push("inner tb"); });
  fire(inner, "ta");
  fire(inner, "tb");
  // outer's ta handler removed: its slot is null now.
  setHandler(outer, ta, null);
  fire(inner, "ta");
  fire(outer, "ta");
  fire(inner, "tb");
  log.push("done");
  return log.join(",");
}
