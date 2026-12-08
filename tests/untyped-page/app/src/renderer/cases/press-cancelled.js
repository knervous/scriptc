// Real input (run.mjs INPUT): a cancelled pointerdown takes the press's mouse events with it and leaves the focus; the click comes.
const box = (id, top, more = "") => `<div id="${id}" ${more} style="position:fixed;left:400px;top:${top}px;width:80px;height:40px"></div>`;
const root = document.createElement("div");
root.innerHTML = `<input id="pressed-field" style="position:fixed;left:400px;top:100px;width:80px;height:20px">` + box("cancelled", 140) + box("with-focus", 200, "tabindex=0") + box("plain", 260);
document.body.append(root);
for (const id of ["cancelled", "with-focus", "plain"]) for (const type of ["pointerdown", "mousedown", "pointermove", "mousemove", "pointerup", "mouseup", "click", "dblclick"]) {
  document.getElementById(id).addEventListener(type, (e) => {
    if (/move/.test(type) && !e.buttons) return;
    console.log("press", id, type, e.detail, document.activeElement.id);
    if (type === "pointerdown" && id !== "plain") e.preventDefault();
    if (type === "dblclick") root.remove();
  });
}
document.getElementById("pressed-field").focus();
