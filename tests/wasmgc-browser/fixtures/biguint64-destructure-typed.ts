// @native-only: typed code constructs the 64-bit integer arrays through the page only under native dyn
// A BigUint64Array over GPU timestamp bytes, destructured and subtracted (a UI renderer's capture probe: `const [start, end]
// = new BigUint64Array(buffer.slice(0)); gpuMs.push(Number(end! - start!) / 1e6)`). Same output as Node.
const bytes = new ArrayBuffer(16);
const view = new DataView(bytes);
view.setBigUint64(0, 1_000_000n, true);
view.setBigUint64(8, 4_500_000n, true);
const [start, end] = new BigUint64Array(bytes.slice(0));
console.log(Number(end! - start!) / 1e6);
