// @ts-nocheck
// IntersectionObserver: the viewport as root, an element root with a rootMargin, the document as root with dnd-kit's
// hundred thresholds and a negative margin; targets clipped by an overflow-hidden ancestor, one off screen; the first
// notification on observe, another when a threshold is crossed, none when none is, takeRecords, the observer's own
// root, rootMargin and thresholds, and the options it refuses. Lines that come later start with "intersection-<root>"
// (each observer's in its own order: a browser calls observers with entries in the same frame in no set order).
const say = (...a) => console.log("intersection", ...a);
const seen = (root, ...a) => console.log(`intersection-${root}`, ...a);
const r = (x) => x && [x.x, x.y, x.width, x.height].map(Math.round).join(",");
const box = document.createElement("div");
box.style.cssText = "position: fixed; left: 0; top: 0; width: 200px; height: 100px; overflow: hidden";
document.body.append(box);
const inner = document.createElement("div");
inner.id = "inner";
inner.style.cssText = "position: absolute; left: 150px; top: 50px; width: 100px; height: 100px";
box.append(inner);
const outside = document.createElement("div");
outside.id = "outside";
outside.style.cssText = "position: fixed; left: 2000px; top: 0; width: 10px; height: 10px";
document.body.append(outside);
const io = new IntersectionObserver((entries, observer) => {
  for (const e of entries) seen("viewport", e.target.id, e.isIntersecting, e.intersectionRatio.toFixed(3), r(e.boundingClientRect), r(e.intersectionRect), typeof e.time, observer === io);
}, { threshold: [0, 0.5, 0.25, 1] });
console.log("io:", io.root, io.rootMargin, JSON.stringify(io.thresholds), io instanceof IntersectionObserver);
io.observe(inner);
io.observe(outside);
console.log("records:", io.takeRecords().length);
const io2 = new IntersectionObserver((entries) => {
  for (const e of entries) seen("element", e.target.id, e.isIntersecting, e.intersectionRatio.toFixed(3), r(e.intersectionRect), r(e.rootBounds));
}, { root: box, rootMargin: "10px 20%", threshold: 0.5 });
console.log("io2:", io2.root === box, io2.rootMargin, JSON.stringify(io2.thresholds));
io2.observe(inner);
const io3 = new IntersectionObserver((entries) => {
  for (const e of entries) seen("document", e.target.id, e.isIntersecting, e.intersectionRatio.toFixed(3), r(e.intersectionRect));
}, { root: document, rootMargin: "-10px -10px -10px -10px", threshold: Array.from({ length: 100 }, (_, i) => i / 100) });
console.log("io3:", io3.root === document, io3.rootMargin, io3.thresholds.length);
io3.observe(inner);
for (const [what, options] of [["margin", { rootMargin: "10em" }], ["threshold", { threshold: 2 }], ["root", { root: {} }]]) {
  try {
    new IntersectionObserver(() => {}, options);
    console.log(what, "made");
  } catch (e) {
    console.log(what + ":", e.name, e.message);
  }
}
setTimeout(() => {
  say("move");
  inner.style.left = "0px";
}, 300);
setTimeout(() => {
  io.disconnect();
  io2.disconnect();
  io3.disconnect();
  box.remove();
  outside.remove();
  say("done");
}, 700);
