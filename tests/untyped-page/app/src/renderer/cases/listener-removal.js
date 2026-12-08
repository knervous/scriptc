// @ts-nocheck
const el = document.getElementById("host");
let n = 0;
const fire = (t) => el.dispatchEvent(new PointerEvent("pointermove", { bubbles: true }));
const h = (e) => { n++; };
el.addEventListener("pointermove", h); fire(); el.removeEventListener("pointermove", h); fire(); console.log("1 plain", n); n = 0;
el.addEventListener("pointermove", h, false); fire(); el.removeEventListener("pointermove", h, false); fire(); console.log("2 options false", n); n = 0;
const id = (x) => x;
const el2 = id(el), h2 = id(h);
el2.addEventListener("pointermove", h2); fire(); el2.removeEventListener("pointermove", h2); fire(); console.log("3 untyped", n); n = 0;
class L { constructor(node, type, handler, options) { this._node = node; this._type = type; this._handler = handler; this._options = options || false; this._node.addEventListener(this._type, this._handler, this._options); }
  dispose() { if (!this._handler) return; this._node.removeEventListener(this._type, this._handler, this._options); this._node = null; this._handler = null; } }
const l = new L(el, "pointermove", h); fire(); l.dispose(); fire(); console.log("4 class", n); n = 0;
const add = (node, type, handler, o) => new L(node, type, handler, o);
const l2 = add(el, "pointermove", (e) => { n++; }); fire(); l2.dispose(); fire(); console.log("5 class inline", n); n = 0;
const l3 = new L(window, "pointermove", (e) => { n++; }, true); fire(); l3.dispose(); fire(); console.log("6 window capture", n); n = 0;
try { const d = new DOMParser().parseFromString("<p>a</p>", "text/html"); console.log(d.body.innerHTML); } catch (e) { console.log("threw " + e); }
const mixed = (e) => { n++; }; el.addEventListener("pointermove", mixed); fire(); const held = { h: mixed, o: el }; held.o.removeEventListener("pointermove", held.h); fire(); console.log("7 mixed", n); n = 0;
function named(e) { n++; } el.addEventListener("pointermove", named); el.addEventListener("pointermove", id(named)); fire(); new Map([["k", named]]).forEach((f) => el.removeEventListener("pointermove", f)); fire(); console.log("8 named", n); n = 0;
class B { constructor() { this.h = this.on.bind(this); el.addEventListener("pointermove", this.h); } on() { n++; } off() { el.removeEventListener("pointermove", this.h); } } const b = new B(); fire(); b.off(); fire(); console.log("9 bound", n); n = 0;
