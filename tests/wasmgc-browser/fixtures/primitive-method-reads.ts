// A method read on an untyped string, number or boolean is a function, as a feature test or an optional call reads it.
const n: any = JSON.parse("3"), s: any = JSON.parse('"ab"'), b: any = JSON.parse("true");
console.log(typeof n.toFixed, typeof n.toPrecision, typeof s.toUpperCase, typeof s.slice, typeof s.trim, typeof b.toString);
console.log(typeof n.trim, typeof s.toFixed, typeof b.slice, typeof n.missing);
console.log(s.replace ? "text" : "other", n.replace ? "text" : "other");
const cut = s.slice, up = s.toUpperCase, fixed = n.toFixed;
console.log(cut.call("wxyz", 1, 3), up.call("xy"), fixed.call(2, 1), s.slice === s.slice);
const show = (v: any): string => typeof v.toFixed === "function" ? v.toFixed(1) : typeof v.trim === "function" ? v.trim() : String(v);
console.log(show(2), show(" a "), show(false));
export {};
