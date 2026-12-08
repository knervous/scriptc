// @ts-nocheck
// a[i] and a[i] = v with a number, on every kind of list an untyped value can be.
const id = (x) => x, show = (...x) => console.log(...x.map((v) => typeof v === "string" ? v : JSON.stringify(v) ?? String(v)));
const holes = id(new Array(4)); holes[2] = "c"; holes[6] = "g";
show("holes", holes.length, holes[0], holes[2], holes[5], holes[6], holes[7], holes[-1], holes[1.5], 1 in holes, 2 in holes);
const filled = id([]); for (let i = 0; i < 300; i++) filled[i] = i * i;
show("filled", filled.length, filled[299], filled[300], filled[4294967295]); filled[4294967295] = "named"; show(filled.length, filled[4294967295]);
const frozen = id(Object.freeze([1, 2])); for (const i of [0, 2]) try { frozen[i] = 9; show("stored"); } catch (e) { show(e.name, e.message); }
const bytes = id(new Uint8Array(3)); bytes[0] = 258; bytes[1] = "7"; bytes[2] = undefined; bytes[3] = 5;
show("bytes", bytes[0], bytes[1], bytes[2], bytes[3], bytes.length);
let asked = 0; bytes[9] = { valueOf() { asked++; return 1; } }; show("asked", asked);
const floats = id(new Float64Array(2)); floats[0] = "x"; floats[1] = -0; show("floats", String(floats[0]), Object.is(floats[1], -0));
const text = id("a\u{1F600}b"); show("text", text[0], text[1].charCodeAt(0), text[2].charCodeAt(0), text[3], text[4], text[-1]);
const view = id(new DataView(new ArrayBuffer(2))); view[0] = "named"; show("view", view[0], view[1]);
