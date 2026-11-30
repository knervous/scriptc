// @world: dom-only
// structuredClone of a Record<string, number> and a Record<string, record> in a browser project: keys in insertion
// order (integer-like keys first, as JavaScript orders them), each value copied.
const scores: Record<string, number> = { b: 2, a: 1, "10": 3, "2": 4 };
const s = structuredClone(scores);
s["c"] = 5; delete s["a"];
console.log(Object.keys(scores).join(), Object.keys(s).join(), s["b"], scores["c"]);
interface Button { label: string; data: string[] }
const buttons: Record<string, Button> = { "2": { label: "y", data: [] }, "1": { label: "x", data: ["a"] }, z: { label: "c", data: [] } };
const b = structuredClone(buttons);
b["1"]!.data.push("q");
console.log(Object.keys(b).join(), buttons["1"]!.data.length, b["1"]!.data.join(), b["z"]!.label);
