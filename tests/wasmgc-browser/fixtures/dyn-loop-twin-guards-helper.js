// Untyped: one loop, its twin's guards failing one at a time. The values come through computed writes, which discovery
// does not see, so it still proves one kind per array: each run takes the loop as written and answers as JavaScript.
function scale(out, src, k, n) { for (let i = 0; i < n; i++) out[i] = src[i] * k; }
function run(h) { scale(h.out, h.src, h.k, h.n); return Array.from(h.out).map((x) => String(x)).join(","); }
export function probe() {
  const h = { out: new Float32Array(4), src: new Float32Array([1, 2, 3, 4]), k: 2, n: 4 };
  const set = (key, v) => { h[key] = v; };
  const lines = ["typed " + run(h)];
  set("s" + "rc", [5, 6, 7, 8]); lines.push("an array input " + run(h));
  set("s" + "rc", new Float64Array([1.5, 2.5, 3.5, 4.5])); lines.push("another kind " + run(h));
  set("s" + "rc", new Float32Array([1, 2])); lines.push("a short input " + run(h));
  set("s" + "rc", new Float32Array([1, 2, 3, 4])); set("k", "3"); lines.push("a string scale " + run(h));
  set("k", 2); set("n", "3"); lines.push("a string bound " + run(h));
  set("n", NaN); lines.push("a NaN bound " + run(h));
  set("n", 4); set("o" + "ut", new Int8Array(4)); lines.push("another output kind " + run(h));
  set("o" + "ut", new Float32Array(2)); lines.push("a short output " + run(h));
  return lines.join("\n");
}
