class Tracker {
  static count = 1;
  static remember(v) { Tracker._last = v; }
}
export function run(out) {
  Tracker.remember("x");
  out(`keys [${Object.keys(Tracker).join(",")}]`);
}
