// A content="drawable" canvas's paint event when something under a drawable element changes
// (drawable-content-change.ts). The proposal lists "the canvas drawable descendants which have changed": a change
// deep inside a drawable element lists that element, not the canvas child it sits in; a change to a non-drawable
// ancestor of drawable elements (a wrapper's style, which they inherit) lists every drawable element under it.
export function run(log, done) {
  const canvas = document.createElement("canvas");
  canvas.setAttribute("content", "drawable");
  canvas.style.cssText = "display:block;width:200px;height:100px";
  const wrap = document.createElement("div");
  wrap.id = "wrap";
  const layer = (id) => {
    const el = document.createElement("div");
    el.id = id;
    el.setAttribute("drawable", "");
    const inner = document.createElement("p");
    const leaf = document.createElement("span");
    leaf.textContent = id;
    inner.appendChild(leaf);
    el.appendChild(inner);
    wrap.appendChild(el);
    return leaf;
  };
  layer("a");
  const bLeaf = layer("b");
  canvas.appendChild(wrap);
  document.body.appendChild(canvas);
  const steps = [
    () => { bLeaf.textContent = "b2"; },
    () => { wrap.style.color = "rgb(200,0,0)"; },
  ];
  let step = 0;
  const next = () => {
    if (step === steps.length) { done(); return; }
    steps[step++]();
  };
  // The first rendering update paints the new elements; each change comes after the previous paint.
  requestAnimationFrame(() => requestAnimationFrame(() => {
    canvas.addEventListener("paint", (event) => {
      const changed = event.changedElements;
      log(`paint ${step} ${Array.isArray(changed)} ${changed.map((e) => e.id).join(",")}`);
      requestAnimationFrame(next);
    });
    next();
  }));
}
