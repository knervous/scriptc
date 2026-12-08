// The page's epoch (scriptc:page-epoch's epoch(), page-epoch.ts) from untyped JavaScript. Its contract: when two calls
// return the same number, every DOM, CSSOM or layout read made at the second returns what it returned at the first. A
// change it reports when nothing changed is allowed; a change it misses never is.
//
// Each kind of change prints `<kind> changed=<bool>` (true: the epoch moved across it), with ` inert` added when the
// change did not show in the read it should move (the probe itself is then wrong, not the epoch). A few quiet steps
// print `same=true`: two calls with nothing between, layout reads alone after a flush, a frame with nothing changed.
// And at every step a checkpoint snapshots what the page reads (the tree and its attributes and text, computed styles,
// boxes, offsets and scroll offsets, form values, focus, the viewport, a drawable canvas child's geometry and hit
// tests); two checkpoints at the same epoch must read the same, and the last lines count and name the ones that did
// not.
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAB4AAAAUCAIAAAAVyRqTAAAAH0lEQVR42mM4ISdHI8QwavSo0aNGjxo9avSo0UPRaAA31GF/7VwxqQAAAABJRU5ErkJggg==";
const PROPS = ["display", "width", "height", "opacity", "color", "background-color", "visibility", "font-size", "margin-left", "transform"];

export async function run(epoch, log, done) {
  const frame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));
  /** Time passing with the program still running (no frame, no turn of the loop). */
  const spin = (ms) => {
    const until = Date.now() + ms;
    while (Date.now() < until);
  };
  const make = (tag, id, css, parent) => {
    const e = document.createElement(tag);
    if (id) e.id = id;
    if (css) e.style.cssText = css;
    if (parent) parent.appendChild(e);
    return e;
  };

  document.body.style.margin = "0";
  const sheet = make("style", "sheet", "", document.head);
  sheet.textContent = "#box { width: 100px; height: 20px; } #box.wide { width: 150px; } #box.tall { height: 40px; } @keyframes pulse { from { opacity: 0.2; } to { opacity: 1; } }";
  const box = make("div", "box", "background:rgb(10,20,30)", document.body);
  const label = make("span", "label", "", box);
  label.textContent = "text";
  const scroller = make("div", "scroller", "width:100px;height:50px;overflow:auto", document.body);
  make("div", "inner", "width:300px;height:300px", scroller);
  const input = make("input", "field", "", document.body);
  const check = make("input", "check", "", document.body);
  check.type = "checkbox";
  const canvas = make("canvas", "canvas", "", document.body);
  canvas.setAttribute("layoutsubtree", "");
  canvas.width = 200;
  canvas.height = 100;
  const drawn = make("div", "drawn", "width:40px;height:30px;background:rgb(200,0,0)", canvas);
  const fader = make("div", "fader", "width:20px;height:20px;background:rgb(0,0,200);opacity:1", document.body);
  const tail = make("div", "tail", "height:1500px", document.body);
  const detached = make("div", "detached", "width:10px", null);
  make("b", "detached-child", "", detached).textContent = "loose";

  // The snapshot: everything a read could see, as one string.
  const name = (el) => (el === null ? "null" : el === undefined ? "undefined" : el.id || el.tagName.toLowerCase());
  const snapshot = () => {
    const parts = [
      `viewport ${innerWidth}x${innerHeight} dpr ${devicePixelRatio} scroll ${scrollX},${scrollY} active ${name(document.activeElement)} title ${document.title}`,
      document.documentElement.outerHTML,
      detached.outerHTML,
      `field ${input.value} check ${check.checked}`,
      `transform ${canvas.getElementTransform(drawn)}`,
      `hit ${name(document.elementFromPoint(5, 5))} ${name(document.elementFromPoint(50, 110))}`,
    ];
    for (const el of document.querySelectorAll("*")) {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      parts.push(`${name(el)} rect ${r.x},${r.y},${r.width},${r.height} offset ${el.offsetLeft},${el.offsetTop},${el.offsetWidth},${el.offsetHeight} client ${el.clientWidth},${el.clientHeight} scroll ${el.scrollLeft},${el.scrollTop},${el.scrollWidth},${el.scrollHeight} style ${PROPS.map((p) => cs.getPropertyValue(p)).join(";")}`);
    }
    return parts.join("\n");
  };
  // A checkpoint: the snapshot between two calls that agree (so a load landing during the reads is not blamed on
  // the epoch), checked against the first snapshot taken at that epoch.
  const seen = new Map();
  const violations = [];
  const checkpoint = (at) => {
    const before = epoch();
    const text = snapshot();
    if (epoch() !== before) return;
    const first = seen.get(before);
    if (first === undefined) seen.set(before, { at, text });
    else if (first.text !== text) {
      const a = first.text.split("\n");
      const b = text.split("\n");
      const i = a.findIndex((l, k) => l !== b[k]);
      violations.push(`violation at ${at} (epoch as at ${first.at}): ${a[i] ?? "(none)"} -> ${b[i] ?? "(none)"}`);
    }
  };
  // One kind of change: the epoch across it, and whether the read it should move moved.
  const probe = (kind, change, read) => {
    try {
      const before = epoch();
      const was = read();
      change();
      const after = epoch();
      const now = read();
      log(`${kind} changed=${before !== after}${was === now ? " inert" : ""}`);
    } catch (e) {
      log(`${kind} threw ${e && e.name}: ${e && e.message}`);
    }
    checkpoint(kind);
  };

  checkpoint("start");
  await frame();
  checkpoint("first frame");
  await frame();
  checkpoint("second frame");

  // Quiet steps.
  const a = epoch();
  const b = epoch();
  log(`noop same=${a === b}`);
  const e = epoch();
  await frame();
  const f = epoch();
  log(`rAF with nothing changed same=${e === f}`);
  // A mutation and the layout read that flushes it, then reads alone: the epoch may move for the flush, not after it.
  label.textContent = "text!";
  void box.offsetWidth;
  const c = epoch();
  void box.offsetWidth;
  void getComputedStyle(box).width;
  void box.getBoundingClientRect();
  void scroller.scrollTop;
  const d = epoch();
  log(`layout read alone same=${c === d}`);
  checkpoint("quiet");

  // Tree structure.
  probe("appendChild", () => box.appendChild(document.createElement("i")), () => box.childElementCount);
  probe("second appendChild in the same turn", () => box.appendChild(document.createElement("i")), () => box.childElementCount);
  probe("removeChild", () => box.removeChild(box.lastElementChild), () => box.childElementCount);
  probe("insertBefore", () => box.insertBefore(document.createElement("u"), label), () => box.firstElementChild.tagName);
  probe("replaceChild", () => box.replaceChild(document.createElement("em"), box.firstElementChild), () => box.firstElementChild.tagName);
  probe("remove", () => box.firstElementChild.remove(), () => box.firstElementChild.tagName);
  probe("innerHTML", () => { tail.innerHTML = "<p id=para>para</p>"; }, () => tail.childElementCount);
  probe("moveBefore", () => box.moveBefore(document.getElementById("para"), label), () => box.firstElementChild.id);
  probe("range deleteContents", () => {
    const range = document.createRange();
    range.selectNodeContents(document.getElementById("para"));
    range.deleteContents();
  }, () => document.getElementById("para").textContent);

  // Attributes.
  probe("setAttribute", () => box.setAttribute("data-x", "1"), () => box.getAttribute("data-x"));
  probe("second setAttribute in the same turn", () => box.setAttribute("data-x", "2"), () => box.getAttribute("data-x"));
  probe("removeAttribute", () => box.removeAttribute("data-x"), () => box.getAttribute("data-x"));
  probe("toggleAttribute", () => box.toggleAttribute("data-on"), () => box.hasAttribute("data-on"));
  probe("id", () => { label.id = "label2"; }, () => label.id);
  probe("className", () => { label.className = "a b"; }, () => label.className);
  probe("classList", () => box.classList.add("wide"), () => box.offsetWidth);
  probe("classList toggle", () => box.classList.toggle("tall"), () => box.offsetHeight);
  probe("dataset", () => { box.dataset.fooBar = "q"; }, () => box.getAttribute("data-foo-bar"));
  probe("hidden", () => { fader.hidden = true; }, () => fader.offsetHeight);
  probe("hidden off", () => { fader.hidden = false; }, () => fader.offsetHeight);

  // Text.
  probe("textContent", () => { label.textContent = "longer text"; }, () => label.textContent);
  probe("text data", () => { label.firstChild.data = "x"; }, () => label.textContent);
  probe("nodeValue", () => { label.firstChild.nodeValue += "yz"; }, () => label.textContent);
  probe("detached textContent", () => { detached.firstChild.textContent = "still loose"; }, () => detached.textContent);
  probe("detached setAttribute", () => detached.setAttribute("title", "t"), () => detached.getAttribute("title"));
  probe("detached appendChild", () => detached.appendChild(document.createElement("i")), () => detached.childElementCount);
  probe("document.title", () => { document.title = "epoch"; }, () => document.title);

  // Inline style and the style sheet.
  probe("style.setProperty", () => box.style.setProperty("margin-left", "7px"), () => getComputedStyle(box).marginLeft);
  probe("style property", () => { box.style.marginLeft = "9px"; }, () => box.offsetLeft);
  probe("style.cssText", () => { fader.style.cssText = "width:24px;height:24px;background:rgb(0,0,200);opacity:1;transition:opacity 20s linear"; }, () => fader.offsetWidth);
  probe("style.removeProperty", () => box.style.removeProperty("margin-left"), () => box.offsetLeft);
  probe("style sheet text", () => { sheet.firstChild.data = sheet.firstChild.data.replace("150px", "170px"); }, () => box.offsetWidth);
  probe("style sheet textContent", () => { sheet.textContent = sheet.textContent.replace("170px", "180px"); }, () => box.offsetWidth);

  // Form state.
  probe("input value", () => { input.value = "typed"; }, () => input.value);
  probe("checked", () => { check.checked = true; }, () => check.checked);
  probe("click on a checkbox", () => check.click(), () => check.checked);

  // Scroll offsets.
  probe("scrollTop", () => { scroller.scrollTop = 40; }, () => scroller.scrollTop);
  probe("second scrollTop in the same turn", () => { scroller.scrollTop = 60; }, () => scroller.scrollTop);
  probe("scrollLeft", () => { scroller.scrollLeft = 30; }, () => scroller.scrollLeft);
  probe("window scrollTo", () => scrollTo(0, 100), () => scrollY);
  probe("window scrollBy", () => scrollBy(0, 20), () => scrollY);
  probe("window scrollTo back", () => scrollTo(0, 0), () => scrollY);

  // Focus.
  probe("focus", () => input.focus(), () => document.activeElement);
  probe("blur", () => input.blur(), () => document.activeElement);

  // A drawable canvas child's geometry (getElementTransform and the hit test read it).
  probe("updateElementGeometry", () => canvas.updateElementGeometry(drawn, { canvasTransform: new DOMMatrix([1, 0, 0, 1, 30, 4]) }), () => String(canvas.getElementTransform(drawn)));
  probe("updateElementGeometry again", () => canvas.updateElementGeometry(drawn, { canvasTransform: new DOMMatrix([2, 0, 0, 2, 0, 0]) }), () => String(canvas.getElementTransform(drawn)));
  probe("clearElementGeometry", () => canvas.clearElementGeometry(drawn), () => String(canvas.getElementTransform(drawn)));
  probe("canvas width", () => { canvas.width = 260; }, () => canvas.offsetWidth);

  // Changes that land later: a transition and an animation as they run, and an image as it loads.
  await frame();
  checkpoint("before the transition");
  fader.style.opacity = "0";
  await frame();
  await frame();
  const t1 = epoch();
  const o1 = getComputedStyle(fader).opacity;
  await frame();
  await frame();
  const t2 = epoch();
  const o2 = getComputedStyle(fader).opacity;
  log(`transition running changed=${t1 !== t2}${o1 === o2 ? " inert" : ""}`);
  // Two looks in one turn, time passing between them: what the second reads may differ.
  checkpoint("transition");
  spin(50);
  checkpoint("transition, later in the same turn");
  fader.style.cssText = "width:24px;height:24px;background:rgb(0,0,200)";
  const pulse = make("div", "pulse", "width:10px;height:10px;background:rgb(0,90,0);animation:pulse 20s linear infinite", document.body);
  await frame();
  await frame();
  const n1 = epoch();
  const p1 = getComputedStyle(pulse).opacity;
  await frame();
  await frame();
  const n2 = epoch();
  const p2 = getComputedStyle(pulse).opacity;
  log(`animation running changed=${n1 !== n2}${p1 === p2 ? " inert" : ""}`);
  checkpoint("animation");
  spin(50);
  checkpoint("animation, later in the same turn");
  pulse.remove();

  // An image's load lands on a thread of its own while the program runs on: the epoch read after it has landed moves
  // if the width it brings shows (consistent), whenever it lands.
  const img = make("img", "img", "", document.body);
  await frame();
  checkpoint("image element");
  img.setAttribute("src", PNG);
  const i1 = epoch();
  const w1 = img.offsetWidth;
  spin(300);
  const i2 = epoch();
  const w2 = img.offsetWidth;
  // The load has landed on its thread but may not be in the document yet: what a read sees now is recorded, so a
  // frame that takes the load in without moving the epoch shows as a violation.
  checkpoint("image landed");
  let w3 = w2;
  for (let k = 0; k < 120 && w3 !== 30; k++) {
    await frame();
    checkpoint("image loading");
    w3 = img.offsetWidth;
  }
  log(`image load consistent=${i1 !== i2 || w1 === w2} width ${w3}`);
  checkpoint("image loaded");
  await frame();
  checkpoint("after the image");

  log(`consistency violations=${violations.length}`);
  for (const v of violations) log(v);
  done();
}
