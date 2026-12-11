// @ts-nocheck
// What Object.prototype.toString and Symbol.toStringTag answer for page objects: their class as the page names it.
// dnd-kit tells the window from a node by it (`Object.prototype.toString.call(el) === "[object Window]"`).
const tag = (v) => Object.prototype.toString.call(v).slice(8, -1);
const el = document.createElement("div");
el.innerHTML = "<i>a</i>";
const out = [tag(window), tag(document), tag(el), tag(document.body), tag(el.firstChild), tag(document.createTextNode("t")), tag(el.style),
  tag(el.classList), tag(el.querySelectorAll("i")), tag(el.children), tag(location), tag(navigator), tag(localStorage), tag(new AbortController().signal),
  tag(matchMedia("(color)")), tag(new window.Event("x")), tag(window.HTMLElement), tag(HTMLElement.prototype), tag(getComputedStyle(el))];
out.push(window[Symbol.toStringTag], el[Symbol.toStringTag], String(window), `${el}`);
const isWindow = (e) => { const s = Object.prototype.toString.call(e); return s === "[object Window]" || s === "[object global]"; };
out.push(isWindow(window), isWindow(el), isWindow(document));
console.log("tags", out.join(" "));
