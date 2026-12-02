var U32 = Uint32Array;
const OFFSET = 2;
function write(data, values) {
  const u32 = data ? new U32(data.buffer, data.byteOffset, data.byteLength / 4) : null;
  let count = 0;
  for (const v of values) {
    if (u32) u32[OFFSET + count] = v;
    count++;
  }
  if (u32) {
    u32[0] = count;
    for (let i = count; i < 4; i++) u32[OFFSET + i] = 7;
  }
  return count;
}
export function run(out) {
  const data = new Float32Array(8);
  const n = write(data, [5, 6]);
  out(`${n} ${Array.from(new Uint32Array(data.buffer)).join(",")} ${write(null, [1])}`);
}
