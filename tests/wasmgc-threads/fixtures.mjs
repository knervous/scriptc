// How each fixture here is driven, for drive.mjs (Node) and web/page.mjs (Chromium). No Node imports.
// A fixture's calls take byte arrays as spans of one shared memory: views of one SharedArrayBuffer for the source
// under Node, (address, length) pairs for the compiled module. The spans start at 1 MiB, above the module's own heap.
export const BASE = 1 << 20, PAGES = 48;
export const memory = { initial: PAGES, maximum: PAGES };
export const layout = { data: [BASE, 1 << 20], bins: [BASE + (1 << 20), 64], cells: [BASE + (1 << 20) + 64, 4] };

/** The calls of a compiled run through startWasmGcThreads' answer. */
export const threadedCalls = (t) => ({
  call: (n, ...a) => t.exports[n](...a), each: (n, ...a) => t.all(n, a), eachWith: (n, f) => t.all(n, f),
  span: (k) => layout[k], workers: t.threads,
});

/** Runs `fixture` through `p` ({ call, each, eachWith?, span, workers }); the driver's own lines go to `print`. */
export async function drive(fixture, p, print) {
  if (fixture === "sum") {
    // Worker k of n takes part(k, n); one thread takes part(0, 1).
    const parts = p.eachWith ? await p.eachWith("part", (k) => [k, p.workers]) : await p.each("part", 0, 1);
    p.call("report", parts.reduce((a, b) => a + b, 0));
    try { if (p.call("twice", 21) === 42) print("twice 21 ok"); await p.each("twice", -1); }
    // The error's name and message: under Node the RangeError itself, from a compiled instance its text.
    catch (e) { print(`refused: ${/\b(\w*Error: [^\n]*)/.exec(String(e?.message ?? e))?.[1] ?? String(e)}`); }
  } else if (fixture === "histogram") {
    p.call("fill", ...p.span("data"));
    for (let round = 0; round < 3; round++) {
      p.call("reset", ...p.span("bins"), ...p.span("cells"));
      const done = await p.each("count", ...p.span("data"), ...p.span("bins"), ...p.span("cells"));
      print(`round ${round} chunks ${done.reduce((a, b) => a + b, 0)}`);
    }
    p.call("report", ...p.span("bins"));
  } else throw new Error(`unknown fixture ${fixture}`);
}
