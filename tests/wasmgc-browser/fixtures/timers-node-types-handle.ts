// @profile: a timer handle is the page's setTimeout handle, a number, as JavaScript on the page sees it; with Node's declarations (this directory's world, or a browser project that includes @types/node) it is typed NodeJS.Timeout, and Node, the oracle, prints "object"
// @expect: number
// A timer handle used as a value: typeof, and passed to clearTimeout.
const h = setTimeout(() => console.log("never"), 0);
console.log(typeof h);
clearTimeout(h);
