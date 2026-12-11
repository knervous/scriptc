// @ts-nocheck
// The receiver a function gets when the page calls it: an event listener's and an `on...` handler's `this` is the
// object it listens on, and an accessor the program defined on a node or the window gets that object.
const out = [];
const el = document.createElement("div");
document.body.appendChild(el);
el.addEventListener("ping", function () { out.push(this === el); });
el.onclick = function () { out.push(this === el, this.tagName); };
window.addEventListener("ping", function () { out.push(this === window); });
el.dispatchEvent(new Event("ping"));
window.dispatchEvent(new Event("ping"));
el.click();
Object.defineProperty(el, "who", { configurable: true, get() { return this === el && this.tagName; } });
Object.defineProperty(window, "whoWindow", { configurable: true, get() { return this === window; } });
out.push(el.who, window.whoWindow);
el.remove();
console.log("receivers", out.join(" "));
