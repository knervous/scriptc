// @native-only: engine dyn cannot marshal the helper module's class value in its key enumeration (SC3002, with or without weak references)
// The browser target's WeakRef and FinalizationRegistry are the page's own: deref() answers a compiled object while it
// is alive (a strong reference here keeps both), and register/unregister take compiled objects as targets and tokens.
import { Geometry, makeTracker } from "./js-weak-ref-registry-helper.js";
const tracker = makeTracker();
const kept = [new Geometry(1), new Geometry(2), new Geometry(3)];
console.log(kept.map((g) => tracker.track(g)).join(","), tracker.track(kept[0]!));
console.log(tracker.upload(), tracker.upload(), kept.map((g) => g.uploads).join(","));
tracker.untrack(kept[1]!);
console.log(tracker.ids(), tracker.upload(), kept.map((g) => g.uploads).join(","), tracker.dropped.length);
