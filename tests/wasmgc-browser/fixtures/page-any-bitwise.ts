// Bitwise operators on the page's untyped values (`keys.ctrl | keys.s` on an any namespace): each operand is read as a
// number, missing members as 0.
declare const keys: any;
(globalThis as any).keys = { ctrl: 2048, s: 49, text: "6", none: undefined };
const chord = keys.ctrl | keys.s;
const taken: number = keys.ctrl | 1;
console.log(chord, taken, keys.text & 3, keys.none | 5, keys.s << 2, keys.ctrl >> keys.none, -keys.s >>> 28, keys.ctrl ^ keys.ctrl);
