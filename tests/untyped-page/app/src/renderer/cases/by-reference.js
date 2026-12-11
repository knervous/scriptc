// @ts-nocheck
// A program object that reaches the page by another road than a member write is that object too: an Error's own
// property, and a value Object.defineProperty puts on a page object. A value that holds itself crosses so as well.
const state = { n: 1 };
state.self = state;
const err = new Error("x");
err.detail = state;
window.lastError = err;
const out = [window.lastError.detail === state];
const el = document.createElement("div");
Object.defineProperty(el, "data", { value: state, configurable: true, writable: true });
out.push(el.data === state, el.data.self === state);
state.n = 2;
out.push(window.lastError.detail.n, el.data.n);
console.log("by reference", out.join(" "));
