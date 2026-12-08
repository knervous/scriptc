// @ts-nocheck
console.log(CSS.escape("codicon-x:1"), CSS.escape("1a"), CSS.escape("-"), CSS.escape("-2"), CSS.escape("a b\u0001"), typeof CSS);
console.log(CSS.supports("display", "grid"), CSS.supports("display", "nope"), CSS.supports("(display: grid)"));
const bytes = new Uint8Array(32), back = crypto.getRandomValues(bytes); console.log(back.length, bytes.some((b) => b !== 0));
const seen = [], inner = document.createElement("i"), outer = document.createElement("b"); outer.append(inner);
outer.addEventListener("q", () => seen.push("capture"), { capture: true, passive: true });
inner.addEventListener("q", () => seen.push("once"), { once: true });
outer.addEventListener("q", () => seen.push("bubble"), { passive: true });
inner.dispatchEvent(new Event("q", { bubbles: true })); inner.dispatchEvent(new Event("q", { bubbles: true })); console.log(seen.join());
// A page has no Node: a library that looks for `process` takes its browser path, and reading it throws.
let found = "none"; if (typeof process !== "undefined" && typeof process?.versions?.node === "string") found = process.platform;
try { found += typeof process.versions; } catch (e) { found += ` ${e instanceof ReferenceError} ${e.message}`; }
console.log("process", typeof process, found);
console.log("window", window.constructor === Window, window.constructor.name);
