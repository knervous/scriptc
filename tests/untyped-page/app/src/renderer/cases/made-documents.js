// @ts-nocheck
const out = (...a) => console.log(a.join(" "));
const doc = new DOMParser().parseFromString('<p id="a" onclick="x()">one <b>two</b><!-- c --></p><img src="data:,x" onerror="y()"><a href="javascript:1">l</a>', "text/html");
out(doc.nodeType, doc.nodeName, doc.body.nodeName, doc.documentElement.nodeName, doc instanceof Document, doc.body.childNodes.length);
out(doc.body.ownerDocument === doc, doc.getElementsByTagName("body")[0] === doc.body, doc === document);
const { createNodeIterator, importNode, createDocumentFragment, implementation } = document;
const it = createNodeIterator.call(doc, doc.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT | NodeFilter.SHOW_COMMENT, null);
let n; const seen = [];
while (n = it.nextNode()) { seen.push(n.nodeName); if (n.nodeName === "B") n.remove(); if (n.nodeType === 1) for (const a of [...n.attributes]) if (a.name.startsWith("on")) n.removeAttribute(a.name); }
out(seen.join());
out(doc.body.innerHTML);
const w = document.createTreeWalker(doc.body, NodeFilter.SHOW_ELEMENT, { acceptNode: (x) => x.nodeName === "IMG" ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
const names = []; while (w.nextNode()) names.push(w.currentNode.nodeName); out(names.join(), w.currentNode.nodeName);
const d2 = implementation.createHTMLDocument(""); d2.body.innerHTML = "<i>x</i>"; out(d2.body.innerHTML, d2.title === "", typeof implementation.createHTMLDocument);
const t = document.createElement("template"); t.innerHTML = "<td>1</td><u>2</u>"; out(t.content.nodeType, t.content.childNodes.length, t.childNodes.length, t.innerHTML);
const c = t.cloneNode(true); c.content.firstChild.remove(); out(t.content.childNodes.length, c.content.childNodes.length, !!t.content.ownerDocument);
const f = createDocumentFragment.call(doc.body.ownerDocument); while (doc.body.firstChild) f.appendChild(doc.body.firstChild);
const g = importNode.call(document, f, true); out(g.nodeType, g.childNodes.length, doc.body.childNodes.length);
