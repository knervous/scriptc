// @ts-nocheck
// A focused control's keys as real input (run.mjs's INPUT: Enter at 4800 ms, Space at 4900 ms, Tab at 5000 ms). The
// page keeps its button focused from 3400 ms until Enter reaches it, however long the native page took to start and
// whatever another case's timer focuses meanwhile; not sooner, so the focus right-press.js reads at the earlier presses
// (2800 and 3000 ms) is still shadow-dom.js's. Enter clicks a button. Space, released, toggles a checkbox through
// its click. Both clicks are trusted and carry no position (`detail` 0). Tab, after the focused checkbox leaves the page,
// goes on from where it was, to the button after it. Before, a native page's focused button ignored both keys
// (todometer's items could not be edited from the keyboard), and Tab started over at the page's first control.
const button = document.createElement("button"), box = document.createElement("input"), after = document.createElement("button");
button.textContent = "keyboard";
box.type = "checkbox";
after.textContent = "after";
for (const [el, left] of [[button, 680], [box, 750], [after, 775]]) el.style.cssText = `position: fixed; left: ${left}px; top: 560px;`;
document.body.append(button, box, after);
let pressed = false;
button.addEventListener("click", (e) => { pressed = true; console.log("press keyboard button", e.detail, e.isTrusted, e.clientX, e.clientY); box.focus(); });
box.addEventListener("click", (e) => { console.log("press keyboard checkbox", box.checked, e.detail, e.isTrusted); setTimeout(() => box.remove()); });
after.addEventListener("focus", () => console.log("press keyboard tab", document.activeElement === after));
// The button keeps the focus until Enter reaches it (another case's timer may take the focus meanwhile).
setTimeout(() => {
  const keep = setInterval(() => { if (pressed) clearInterval(keep); else if (document.activeElement !== button) button.focus(); }, 20);
}, 3400);
