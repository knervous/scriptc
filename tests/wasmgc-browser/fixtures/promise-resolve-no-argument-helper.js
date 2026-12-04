// A promise resolved with no argument (LUI's tests: `await new Promise((r) => { queueMicrotask(() => r()); })`):
// JavaScript resolves it with undefined. tsc asks JavaScript for a JSDoc hint (TS2810); the build must not.
export async function run() {
  const out = [];
  const a = await new Promise((resolve) => { resolve(); });
  out.push(String(a));
  const b = await new Promise((r) => setTimeout(r, 0));
  out.push(String(b));
  const c = await new Promise((r) => { queueMicrotask(() => r()); });
  out.push(String(c));
  let n = 0;
  await new Promise((r) => { n++; r(); });
  out.push(n);
  return out.join(",");
}
