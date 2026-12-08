// @ts-nocheck
// Shadow roots: styles, the trees, hit tests, focus and events, then a real click (run.mjs INPUT) and a painted pixel (PAINTED there).
const error = (f) => { try { return String(f()); } catch (e) { return e.name + ": " + e.message; } };
const page = document.createElement("style");
page.textContent = `.shadow-item { color: rgb(1, 1, 1); background: rgb(255, 0, 0) !important; padding-left: 9px }
  #shadow-host { --accent: rgb(0, 128, 0); color: rgb(9, 8, 7); font-size: 15px }
  #shadow-host.by-page { border-top-color: rgb(5, 5, 5) }`;
document.head.append(page);
const around = document.createElement("div"), host = document.createElement("div");
around.className = "mac";
host.id = "shadow-host";
host.className = "by-page";
host.innerHTML = "<b id='light'>light</b>";
host.style.cssText = "position:fixed;left:620px;top:0;width:80px;height:60px;z-index:99999";
around.append(host);
document.body.append(around);

// The trees.
console.log(host.shadowRoot, error(() => host.attachShadow()), error(() => host.attachShadow({ mode: "half" })));
const root = host.attachShadow({ mode: "open" });
console.log(root === host.shadowRoot, root instanceof ShadowRoot, root instanceof DocumentFragment, root instanceof Element, String(root), root.nodeType, root.nodeName, root.mode, root.host === host);
console.log(error(() => host.attachShadow({ mode: "open" })), error(() => document.createElement("img").attachShadow({ mode: "open" })), error(() => document.body.append(root)), error(() => root.cloneNode(true)));
const style = document.createElement("style");
style.textContent = `:host { border: 1px solid rgb(0, 0, 250); background: rgb(250, 250, 250) }
  .shadow-item { height: 20px; background: rgb(0, 0, 255); outline: none }
  .shadow-item.accent { background-color: var(--accent) }
  .shadow-item:focus { margin-left: 3px }
  :host-context(.mac) .shadow-item { letter-spacing: 1px }
  :host-context(.mac:lang(ja)) .shadow-item { letter-spacing: 2px }
  :host-context(.dark) .shadow-item { color: rgb(200, 200, 200) }
  :host(.by-page) .shadow-item { word-spacing: 4px }
  :host(.other) .shadow-item { word-spacing: 5px }`;
root.append(style);
const menu = document.createElement("div");
menu.innerHTML = `<div class="shadow-item" id="one" tabindex="0"><span id="label">One</span></div><div class="shadow-item accent" id="two" tabindex="0">Two</div>`;
root.append(menu);
const one = root.getElementById("one"), two = root.querySelector("#two"), label = root.querySelector("#label"), light = document.getElementById("light");
console.log(root.childNodes.length, root.firstChild === style, root.lastElementChild === menu, menu.parentNode === root, menu.parentElement, root.parentNode, root.isConnected, one.isConnected);
console.log(host.childNodes.length, host.firstChild === light, host.innerHTML, host.textContent, light.parentNode === host, light.offsetWidth, light.getClientRects().length);
console.log(document.getElementById("one"), document.querySelector(".shadow-item"), document.querySelectorAll("#two").length, host.querySelectorAll("*").length, root.querySelectorAll(".shadow-item").length, root.querySelector("#light"));
console.log(one.getRootNode() === root, one.getRootNode({ composed: true }) === document, host.getRootNode() === document, root.getRootNode() === root, host.contains(one), root.contains(one), document.contains(one));
console.log(one.closest("#shadow-host"), one.closest("div") === one, one.matches(":first-child"), root.innerHTML.length > 100, root.ownerDocument === document, document.compareDocumentPosition(one) & 1);

// Styles: the root's own apply inside only, the page's stay out, inherited values and custom properties come in.
const look = () => { const s = getComputedStyle(one); return [s.color, s.backgroundColor, s.paddingLeft, s.fontSize, s.letterSpacing, s.wordSpacing].join(" "); };
console.log(look());
console.log(getComputedStyle(two).backgroundColor, getComputedStyle(host).borderTopColor, getComputedStyle(host).borderLeftColor, getComputedStyle(host).backgroundColor);
around.lang = "ja";
console.log(look());
around.lang = "";
around.classList.add("dark");
console.log(look());
around.className = "";
console.log(look());
host.className = "other";
console.log(look());
host.style.setProperty("--accent", "rgb(0, 130, 0)");
console.log(getComputedStyle(two).backgroundColor);
host.style.setProperty("--accent", "rgb(0, 255, 0)");
const outside = document.createElement("div");
outside.className = "shadow-item accent";
document.body.append(outside);
console.log(getComputedStyle(outside).backgroundColor, getComputedStyle(outside).height);
outside.remove();
const late = document.createElement("style");
late.textContent = ".shadow-item { padding-top: 2px }";
root.append(late);
const before = getComputedStyle(one).paddingTop;
late.textContent = ".shadow-item { padding-top: 3px }";
const changed = getComputedStyle(one).paddingTop;
late.remove();
console.log(before, changed, getComputedStyle(one).paddingTop);

// Hit tests and geometry.
const at = one.getBoundingClientRect();
console.log(at.x, at.y, at.width, at.height, one.offsetParent === null, host.clientHeight);
console.log(document.elementFromPoint(690, 10) === host, root.elementFromPoint(690, 10) === one, root.elementFromPoint(690, 30) === two, root.elementFromPoint(690, 55) === host, root.elementFromPoint(400, 400) === document.elementFromPoint(400, 400));
console.log(root.elementsFromPoint(690, 10).slice(0, 4).map((e) => e.id || e.tagName).join(" "), "|", document.elementsFromPoint(690, 10).slice(0, 2).map((e) => e.id || e.tagName).join(" "));

// Focus, and events on their way out.
const name = (t) => t === window ? "window" : t === document ? "document" : t === root ? "root" : t === null ? "null" : t === undefined ? "undefined" : t.id || t.tagName;
const heard = [];
const listen = (target, types, options) => { for (const type of types) target.addEventListener(type, (e) => heard.push(`${name(target)} ${type} ${name(e.target)}${"relatedTarget" in e ? " from " + name(e.relatedTarget) : ""} ${e.eventPhase}`), options); };
const told = (what) => { console.log(what + ": " + heard.join(", ")); heard.length = 0; };
for (const target of [one, root, host, document]) listen(target, ["focusin", "focusout", "plain", "far"]);
listen(host, ["plain", "far", "still"], true);
listen(window, ["far"]);
const button = document.createElement("button");
button.id = "shadow-outside";
document.body.append(button);
button.focus();
told("outside");
one.focus();
told("into the root");
console.log(name(document.activeElement), name(root.activeElement), getComputedStyle(one).marginLeft, document.querySelector(":focus") === host);
two.focus();
told("inside the root");
console.log(name(document.activeElement), name(root.activeElement));
button.focus();
told("out of the root");
console.log(name(document.activeElement), name(root.activeElement));
one.dispatchEvent(new Event("plain", { bubbles: true }));
told("not composed");
let kept, path;
host.addEventListener("far", (e) => { path = e.composedPath().map(name).join(" "); }, { once: true });
const far = new Event("far", { bubbles: true, composed: true });
one.dispatchEvent(far);
told("composed");
console.log(path, "|", far.composed, name(far.target), far.composedPath().length);
const still = new Event("still", { composed: true });
label.dispatchEvent(still);
told("not bubbling");
kept = new Event("plain");
one.dispatchEvent(kept);
console.log(name(kept.target));
heard.length = 0;
one.dispatchEvent(new MouseEvent("far", { bubbles: true, composed: true, relatedTarget: two }));
told("related inside");
one.dispatchEvent(new MouseEvent("far", { bubbles: true, composed: true, relatedTarget: button }));
told("related outside");

// A closed root.
const shut = document.createElement("div");
const inside = shut.attachShadow({ mode: "closed" });
inside.innerHTML = "<p id='hidden'>x</p>";
document.body.append(shut);
shut.addEventListener("far", (e) => console.log("closed", e.composedPath().map(name).join(" "), e.target === shut));
inside.getElementById("hidden").addEventListener("far", (e) => console.log("closed inside", e.composedPath().length, e.target.id));
inside.firstChild.dispatchEvent(new Event("far", { bubbles: true, composed: true }));
heard.length = 0;
console.log(shut.shadowRoot, inside.mode, shut.innerHTML === "", shut.offsetHeight > 0);
shut.remove();
console.log(inside.isConnected, inside.host === shut);
button.remove();

// A host taken out and put back keeps its root; a copy has none.
host.remove();
console.log(one.isConnected, host.shadowRoot === root);
around.append(host);
console.log(one.offsetHeight, getComputedStyle(one).backgroundColor, host.cloneNode(true).shadowRoot, host.cloneNode(true).childNodes.length);

// The real click, on `two`.
for (const type of ["pointerdown", "mousedown", "click"]) for (const target of [document, root]) target.addEventListener(type, (e) => {
  if (e.clientX < 620 || e.clientY > 60) return;
  console.log("shadow", name(target), type, name(e.target), e.composedPath().length, name(document.activeElement), name(root.activeElement), e.offsetX, e.offsetY);
});

// The field press-cancelled.js focused has the focus again.
document.getElementById("pressed-field").focus();
