// @ts-nocheck
// element.attributes is one live map; a method looked up on a prototype is found there; names keep their prefix.
const el = document.createElement("div");
el.innerHTML = `<p id="a" title="t" onclick="x()">one</p><svg><a xlink:href="javascript:1" href="b" viewbox="0"></a></svg><form action="/q"><input name="n"></form>`;
const p = el.firstChild, link = el.querySelector("a"), form = el.querySelector("form");
console.log(p.attributes === p.attributes, p.attributes instanceof NamedNodeMap, p.attributes.length, p.attributes[2].name, p.attributes.item(1).value, p.attributes.getNamedItem("id").value, p.attributes[9], p.attributes.item(9));
console.log(Array.from(p.attributes, (a) => a.name).join(), form.childNodes === form.childNodes, form.attributes === form.attributes);
console.log(Array.from(link.attributes, (a) => [a.name, a.localName, a.prefix, a.namespaceURI, a.value].join()).join(" | "), link.getAttributeNames().join());
const lookup = (object, name) => { while (object !== null) { const d = Object.getOwnPropertyDescriptor(object, name); if (d) return d.get ?? d.value; object = Object.getPrototypeOf(object); } return null; };
for (const name of ["removeAttributeNode", "getAttributeNode", "getAttributeNames", "attributes", "cloneNode", "remove", "nextSibling", "childNodes", "parentNode", "shadowRoot"]) console.log(name, typeof lookup(Element.prototype, name));
const attributes = lookup(Element.prototype, "attributes"), removeNode = lookup(Element.prototype, "removeAttributeNode");
for (const node of [p, link]) { const all = attributes.call(node); let l = all.length; while (l--) if (/^on|javascript/.test(all[l].name + all[l].value) || /javascript/.test(all[l].value)) removeNode.call(node, all[l]); }
console.log(p.outerHTML, link.outerHTML);
link.setAttributeNS("http://www.w3.org/1999/xlink", "xlink:href", "c"); console.log(link.getAttribute("xlink:href"), link.getAttributeNS("http://www.w3.org/1999/xlink", "href"), link.hasAttribute("xlink:href")); link.removeAttribute("xlink:href"); console.log(link.outerHTML);
