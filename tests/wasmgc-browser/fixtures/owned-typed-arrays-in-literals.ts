// A typed array read only inside a record literal, a `switch` case or a spread's changed fields is still used there: it is not
// freed at the return (backend/wasmgc/owned-bytes.ts). After each case many arrays of the same size are made and filled, so
// storage freed too early is handed out again before it is read.
function churn(): void { for (let i = 0; i < 200; i++) { const junk = new Float32Array(64); junk.fill(-7); if (junk[1]! !== -7) console.log("?"); } }
interface Mesh { positions: Float32Array; normals: Float32Array; count: number }
function mesh(n: number): Mesh { const positions = new Float32Array(n), normals = new Float32Array(n); positions[0] = 5; normals[1] = 6; return { positions, normals, count: n }; }
function changed(m: Mesh, k: number): Mesh { const normals = new Float32Array(64); normals[1] = k; return { ...m, normals }; }
const kept: Float32Array[] = [];
function inSwitch(n: number): number {
  const a = new Float32Array(64); a[1] = n;
  switch (n) { case 1: kept.push(a); break; case 2: return 0; default: kept.push(a); }
  return a[1]!;
}
function switched(n: number): number { switch (n) { case 0: { const a = new Float32Array(64); a[0] = 3; churn(); return a[0]!; } default: { const b = new Float32Array(64); b[0] = 4; kept.push(b); return b[0]!; } } }
function pair(n: number): [Float32Array, Float32Array] { const a = new Float32Array(n), b = new Float32Array(n); a[1] = 8; b[1] = 9; return [a, b]; }
function untyped(n: number): unknown { const a = new Float32Array(n); a[1] = 12; return { a, list: [a] }; }

const m = mesh(64), c = changed(m, 7); churn();
console.log(m.positions[0], m.normals[1], m.count, c.positions[0], c.normals[1]);
console.log(inSwitch(1), inSwitch(2), inSwitch(3), switched(0), switched(1)); churn();
console.log(kept.map((k) => `${k[0]} ${k[1]}`).join(" | "));
const [a, b] = pair(64), u = untyped(64) as { a: Float32Array; list: Float32Array[] }; churn();
console.log(a[1], b[1], u.a[1], u.list[0]![1]);
const direct = { data: new Float32Array(64).fill(2), n: 1 }; churn(); console.log(direct.data[63], direct.n);
