// @ts-nocheck
const { getPrototypeOf, getOwnPropertyDescriptor } = Object;
const unapply = (fn) => (self, ...args) => Reflect.apply(fn, self, args);
function lookupGetter(object, prop) {
  while (object !== null) {
    const desc = getOwnPropertyDescriptor(object, prop);
    if (desc) {
      if (desc.get) return unapply(desc.get);
      if (typeof desc.value === "function") return unapply(desc.value);
    }
    object = getPrototypeOf(object);
  }
  return () => null;
}
const E = window.Element.prototype;
const out = [];
const el = document.createElement("div");
el.innerHTML = "<b>one</b><i>two</i>";
document.body.appendChild(el);
const show = (v) => v === null ? "null" : v === undefined ? "undefined" : typeof v === "object" ? (v.nodeName ?? "list " + v.length) : String(v);
for (const k of ["cloneNode", "nextSibling", "childNodes", "parentNode", "shadowRoot", "nodeType", "remove", "missing"]) {
  out.push(k + ":" + show(lookupGetter(E, k)(el.firstChild)));
}
out.push(el.childNodes.length, typeof HTMLElement, "matches" in E, "id" in E, "nope" in E);
out.push(getPrototypeOf(el) === HTMLDivElement.prototype, HTMLElement.prototype.constructor === HTMLElement, E.matches.call(el, "div"));
console.log(out.join(" "));
