// @world: dom-only
// console.log of compiled records holding arrays in a browser project (DOM library only, the page's console): each
// array prints with its elements, as the values are at the call (a later write shows only in a later log).
const r = { a: 1, c: [true] };
console.log(r, { d: [1, 2] }, { e: ["x"] }, [[true]]);
console.log({ deep: { list: [1, [2, 3]], tags: ["t"] } }, [{ n: [4] }, { n: [] }]);
r.c.push(false);
console.log(r);
console.error({ err: [5, 6] });
