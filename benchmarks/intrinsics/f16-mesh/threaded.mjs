// The f16-mesh threaded program for the threads=shared lanes (../common/threads.mjs): shared.ts, one instance per
// worker on one shared memory. The owner's instance builds the mesh; a round resets the counter and lets every worker
// pack and unpack chunks until none are left, ROUNDS rounds as in main.ts. One untimed round starts the workers. The
// result line is main.ts's.
const V = 160000, F = 8, ROUNDS = 4;
// The spans start at 1 MiB, above the module's own heap.
const mesh = 1 << 20, packed = mesh + V * F * 4, back = packed + V * F * 2, cells = back + V * F * 4;
const pages = Math.ceil((cells + 64) / 65536);
const span = { mesh: [mesh, V * F * 4], packed: [packed, V * F * 2], back: [back, V * F * 4], cells: [cells, 4] };

export const program = "shared.ts";
export const memory = { initial: pages, maximum: pages, shared: true };
export const jsReference = { name: "js 4 workers", argv: ["workers.ts", "4"], note: "4 worker_threads over SharedArrayBuffer, chunks claimed from a WorkCounter (split.ts)" };

export async function run(threads) {
  const m = threads.exports;
  m.fill(...span.mesh);
  const round = () => { m.reset(...span.cells); return threads.all("work", [...span.mesh, ...span.packed, ...span.back, ...span.cells]); };
  await round();
  const t0 = performance.now();
  for (let r = 0; r < ROUNDS; r++) await round();
  const ms = performance.now() - t0;
  // f16.ts keeps two small scratch arrays at its top level, so each instance takes a few bytes of the shared heap,
  // whose top the module keeps at byte 128 of the memory (bytes.ts): it must stay below the spans.
  const top = new Int32Array(threads.memory.buffer, 128, 1)[0];
  if (top > mesh) throw new Error(`the module's shared heap reaches ${top}, past the spans at ${mesh}`);
  return `bytes ${V * F * 4} -> ${V * F * 2} max position error ${m.error(...span.mesh, ...span.back)} packed ${m.checksum(...span.packed)}\ntime ${ms.toFixed(1)}\n`;
}
