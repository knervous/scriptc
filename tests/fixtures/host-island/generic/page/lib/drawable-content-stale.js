// A content="drawable" canvas's paint event lists only elements that are its drawable descendants when it fires
// (drawable-content-stale.ts). Step 1: a drawable element changed and then moved out of the canvas before the
// rendering update is not listed. Step 2: an element with a drawable attribute inside a nested plain canvas is not
// one of this canvas's drawables (its nearest canvas is the plain one), so its change is not listed.
export function run(log, done) {
  const canvas = document.createElement("canvas");
  canvas.setAttribute("content", "drawable");
  canvas.style.cssText = "display:block;width:200px;height:100px";
  const wrap = document.createElement("div");
  const layer = (id, parent) => {
    const el = document.createElement("div");
    el.id = id;
    el.setAttribute("drawable", "");
    const leaf = document.createElement("span");
    leaf.textContent = id;
    el.appendChild(leaf);
    parent.appendChild(el);
    return [el, leaf];
  };
  const [, aLeaf] = layer("a", wrap);
  const [b, bLeaf] = layer("b", wrap);
  const plain = document.createElement("canvas");
  const [, xLeaf] = layer("x", plain);
  wrap.appendChild(plain);
  canvas.appendChild(wrap);
  const outside = document.createElement("div");
  document.body.appendChild(canvas);
  document.body.appendChild(outside);
  const steps = [
    () => { aLeaf.textContent = "a2"; bLeaf.textContent = "b2"; outside.appendChild(b); },
    () => { aLeaf.textContent = "a3"; xLeaf.textContent = "x2"; },
  ];
  let step = 0;
  const next = () => {
    if (step === steps.length) { done(); return; }
    steps[step++]();
  };
  requestAnimationFrame(() => requestAnimationFrame(() => {
    canvas.addEventListener("paint", (event) => {
      const changed = event.changedElements;
      const ids = changed.map((e) => e.id);
      const foreign = changed.some((e) => e.closest("canvas") !== canvas || !e.hasAttribute("drawable"));
      log(`paint ${step} a=${ids.includes("a")} b=${ids.includes("b")} x=${ids.includes("x")} foreign=${foreign}`);
      requestAnimationFrame(next);
    });
    next();
  }));
}
