// @ts-nocheck
// Symbol-keyed properties the program puts on page objects (radix-ui marks the window with
// `window[Symbol.for("radix-ui")] = true`): read back, tested with `in`, listed, kept per object, deleted, defined.
const mark = Symbol.for("radix-ui"), own = Symbol("own");
window[mark] = true;
const el = document.createElement("div"), other = document.createElement("div");
el[own] = { n: 1 };
const out = [window[mark], mark in window, el[own].n, other[own], own in other, Object.getOwnPropertySymbols(el).length, Object.getOwnPropertySymbols(el)[0] === own];
el[own].n = 2;
out.push(el[own].n);
delete el[own];
out.push(el[own], own in el);
Object.defineProperty(el, own, { get: () => "got", configurable: true });
out.push(el[own], Symbol.for("radix-ui") in window);
console.log("symbol keys", out.join(" "));
