// The hash threaded program for the threads=shared lanes (../common/threads.mjs): shared.ts, one instance per worker on
// one shared memory. A CRC round resets the counter, lets every worker CRC chunks until none are left, and joins the
// chunks' CRCs on the owner's instance; main.ts's 8 CRC rounds are 8 such rounds, after one untimed round. xxHash32 and
// xxHash64 run on the owner's instance as in main.ts. The result lines are main.ts's; the lanes compare time.crc32, the
// part that is threaded.
const SIZE = 4 << 20, CHUNKS = 32;
// The spans start at 16 MiB: filling the corpus takes a 4 MiB array from the module's own heap first.
const data = 16 << 20, out = data + SIZE, cells = out + CHUNKS * 4;
const pages = Math.ceil((cells + 64) / 65536);
const span = { data: [data, SIZE], out: [out, CHUNKS * 4], cells: [cells, 4] };

export const program = "shared.ts";
export const memory = { initial: pages, maximum: pages, shared: true };
export const timeKey = "time.crc32";
export const jsReference = { name: "js 4 workers", argv: ["workers.ts", "4"], note: "4 worker_threads over SharedArrayBuffer, the same CRC-32 split (hashes.ts)" };

export async function run(threads) {
  const m = threads.exports;
  m.fill(...span.data);
  const crc = async () => { m.reset(...span.cells); await threads.all("work", [...span.data, ...span.out, ...span.cells]); return m.combine(...span.out); };
  await crc();
  let a = 0, c = 0, b = "";
  const t0 = performance.now();
  a = m.xxh32Rounds(...span.data);
  const t1 = performance.now();
  for (let r = 0; r < 8; r++) c = await crc();
  const t2 = performance.now();
  b = m.xxh64Rounds(...span.data);
  const t3 = performance.now();
  const top = new Int32Array(threads.memory.buffer, 128, 1)[0];
  if (top > data) throw new Error(`the module's shared heap reaches ${top}, past the spans at ${data}`);
  return [`xxh32 ${a} crc32 ${c} xxh64 ${b}`, m.abc(), `time.xxh32 ${(t1 - t0).toFixed(1)}`, `time.crc32 ${(t2 - t1).toFixed(1)}`,
    `time.xxh64 ${(t3 - t2).toFixed(1)}`, `time ${(t3 - t0).toFixed(1)}`].join("\n") + "\n";
}
