// A drawable canvas's paint event when a child's rendering changes (drawable-canvas-change.ts): fired with that
// child in changedElements, without a requestPaint.
export function run(done) {
  const canvas = document.createElement("canvas");
  canvas.layoutSubtree = true;
  canvas.style.cssText = "display:block;width:200px;height:100px";
  const a = document.createElement("div");
  a.id = "a";
  a.textContent = "one";
  const b = document.createElement("div");
  b.id = "b";
  b.textContent = "two";
  canvas.append(a, b);
  document.body.appendChild(canvas);
  // The first rendering update paints both new children; the change comes a frame after that, so its paint lists b.
  requestAnimationFrame(() => requestAnimationFrame(() => {
    canvas.addEventListener("paint", (event) => {
      const changed = event.changedElements;
      done(`paint ${Array.isArray(changed)} ${changed.map((e) => e.id).join(",")}`);
    });
    b.textContent = "three";
    requestAnimationFrame(() => requestAnimationFrame(() => done("no paint")));
  }));
}
