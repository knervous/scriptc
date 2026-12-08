// An untyped instance whose class keeps an element in a field.
const t = (k, f) => { try { console.log(k, f()); } catch (e) { console.log(k, "THREW", e.message); } };
const id = (x) => x;
class Emitter { get event() { return this._e ??= (f) => { (this.fs ??= []).push(f); return this.fs.length; }; } fire(v) { for (const f of this.fs ?? []) f(v); } }
class Size { constructor(w, h) { this.w = w; this.h = h; } }
class Box {
  constructor() {
    this._on = new Emitter();
    this.domNode = document.createElement("div");
    this._size = new Size(1, 2);
    this.onDid = this._on.event;
  }
  add(p) { this._preferred = p; return this; }
  fire() { this._on.fire("fired"); }
  get size() { return this._size; }
}
const b = id(new Box());
t("node", () => b.domNode.tagName);
t("call field", () => b.onDid((v) => console.log(v)));
t("fire", () => b.fire());
t("getter", () => b.size.w);
t("keys", () => Object.keys(b).join());
t("missing", () => typeof b.nothing);
t("has", () => "domNode" in b && b.hasOwnProperty("domNode"));
