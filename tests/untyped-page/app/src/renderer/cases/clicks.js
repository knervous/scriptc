// @ts-nocheck
// element.click() sends a mouse event at no position, with no click count.
const button = document.createElement("button");
document.body.append(button);
button.addEventListener("click", (e) => console.log(e.type, e.detail, e.button, e.buttons, e.clientX, e.clientY, e.shiftKey, e.ctrlKey, e.isTrusted, e.relatedTarget, e.bubbles, e.which, e.movementX, e instanceof MouseEvent));
button.click();
button.disabled = true;
button.click();
button.remove();
