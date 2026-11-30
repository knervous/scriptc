// Untyped: a loop whose arrays the program stores as Float32Arrays (its twin's kind), run over compiled arrays and then
// over Float32Arrays viewing a page ArrayBuffer (a Response body). With page buffers kept the page's, such a view is the
// page's own, not a compiled typed array: the twin's guard fails, the loop runs as written, and its writes reach the
// page buffer. (The page views come through computed writes, which discovery does not see.)
function addOne(out, src, n) { for (let i = 0; i < n; i++) out[i] = src[i] + 1; }
function run(h) { addOne(h.out, h.src, h.n); return Array.from(h.out).join(","); }
export async function probe() {
  const h = { out: new Float32Array(4), src: new Float32Array([1.5, 2.5, 3.5, 4.5]), n: 4 };
  const set = (key, v) => { h[key] = v; };
  const lines = ["compiled " + run(h)];
  const pageBuffer = await new Response(new Uint8Array(16)).arrayBuffer();
  set("o" + "ut", new Float32Array(pageBuffer));
  run(h);
  lines.push("into the page " + Array.from(new Float32Array(pageBuffer)).join(","));
  set("s" + "rc", new Float32Array(pageBuffer));
  set("o" + "ut", new Float32Array(4));
  lines.push("from the page " + run(h));
  return lines.join("\n");
}
