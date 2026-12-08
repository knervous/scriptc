// Real input (run.mjs INPUT): a right press and, on a Mac, a press with Control ask for the context menu.
const pressed = document.createElement("div");
pressed.style.cssText = "position:fixed;left:500px;top:100px;width:80px;height:40px";
document.body.append(pressed);
for (const type of ["pointerdown", "mousedown", "contextmenu", "pointerup", "mouseup", "auxclick", "click"]) {
  pressed.addEventListener(type, (e) => {
    console.log("right", type, e.button, e.buttons, e.detail, e.ctrlKey, e.clientX, e.composed, document.activeElement.id);
    if (type === "contextmenu") e.preventDefault();
  });
}
