// @ts-nocheck: like a bundle of untyped JavaScript, whose deletes the checker does not judge
class Tracker {
  static remember(v) { Tracker._last = v; this._count = (this._count ?? 0) + 1; }
  static forget() {
    delete Tracker._last;
    delete this["_count"];
  }
  static show() { return `${String(Tracker._last)} ${String(Tracker._count)}`; }
}
export function run(out) {
  Tracker.remember("x");
  out(Tracker.show());
  Tracker.forget();
  out(`${Tracker.show()} ${String(Tracker._last ?? "gone")}`);
  Tracker.remember("y");
  out(Tracker.show());
}
