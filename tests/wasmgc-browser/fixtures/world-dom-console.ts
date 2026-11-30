// @world: dom-only
// console in a browser project (DOM library only, no Node types): the call reaches the page's console. With Node's
// declarations, as every other fixture has them, console is the compiled printer instead, so this is the only cover of
// the page path.
console.log("s", 1, -0, 0.1 + 0.2, NaN, Infinity, true, null, undefined);
console.log([1, "a", [2, 3]], { a: 1, b: "x" }, [], {});
console.log(`${1}${"x"}`, String(12.5), (255).toString(16), 1e21, 2 ** -20);
console.error("to stderr", 2);
console.warn("warn", [1]);
console.info("info", { k: null });
