// releaseTree over a subtree (one freeNodes command per batch): every handle in the tree names no node afterwards on either side,
// a node moved out of the tree before the release survives, a template clone's members that were never used are dropped, and a
// handle reused afterwards names only its new node.
import { adoptNode, cloneTemplate, domTemplate, flushDom, nodeOf, page, releaseTree, type DomDocument } from "dom-stream/dom";

const log: string[] = [];

function names(hs: number[]): string {
  return hs.map((h) => { const n = nodeOf(h); return n === null ? "-" : n.nodeName; }).join(" ");
}

export function run(): string {
  try {
    return body();
  } catch (err) {
    return log.join("|") + "|threw " + String(err);
  }
}

function body(): string {
  const doc = adoptNode(document) as DomDocument;
  const pageBody = adoptNode(document.body);
  const box = doc.createElement("section");
  pageBody.appendChild(box);
  // A tree of created nodes, one moved out before the release.
  const root = doc.createElement("div"), a = doc.createElement("p"), b = doc.createElement("b"), moved = doc.createElement("i");
  root.appendChild(a);
  a.appendChild(b);
  a.appendChild(moved);
  a.appendChild(doc.createTextNode("text"));
  box.appendChild(root);
  box.appendChild(moved);
  const created = [root.handle, a.handle, b.handle, moved.handle];
  // A template clone, only its root and one member used.
  const t = domTemplate("<ul><li><em></em></li><li></li></ul>");
  const clone = cloneTemplate(t, doc);
  box.appendChild(clone);
  const li1 = clone.firstChild!, em = li1.firstChild!, li2 = li1.nextSibling!;
  const cloned: number[] = [clone.handle, li1.handle, em.handle, li2.handle];
  // One member is used on the page (its page node read); the others never are.
  page(em);
  log.push(names(created), names(cloned));
  box.removeChild(root);
  box.removeChild(clone);
  releaseTree(root);
  releaseTree(clone);
  log.push(names(created), names(cloned));
  // Handles are reused: each new node is the only node its handle names, on both sides.
  const again: string[] = [];
  for (let i = 0; i < 6; i++) {
    const n = doc.createElement(i % 2 === 0 ? "q" : "s");
    box.appendChild(n);
    again.push(`${n.handle === nodeOf(n.handle)!.handle}:${page(n).nodeName}`);
  }
  log.push(again.join(" "));
  flushDom();
  log.push((page(box) as Element).innerHTML);
  return log.join("|");
}
