// Element reads and writes of number arrays held in locals, across everything that can change such an array
// between two of them.
const make = () => { const o = JSON.parse("{}"); o.a = [1, 2, 3, 4]; o.b = [10, 20, 30, 40]; return o; };
function shrink(arr) { arr.length = 2; }
function peek(arr, i) { return arr[i]; }
function grow(arr) { arr.push("five"); }
function swap(o) { o.a = [7, 8]; }
/** @param {Array<number>} p @param {Array<number>} q */
function sum4(p, q) { const s = p[0] + p[1] + p[2] + p[3]; q[0] = s; return s + q[0] * 2; }
/** @param {Array<number>} a */
function reads(a) {
  const out = [];
  const x = a[0] * 2;
  grow(a);
  const y = a[1] * 2, z = peek(a, 4);
  out.push(x, y, z, a.length);
  shrink(a);
  out.push(a[0] + a[1], peek(a, 2), peek(a, 3) === undefined, a.length);
  return out.join(" ");
}
/** @param {Array<number>} a @param {Array<number>} b */
function aliasing(a, b) {
  const p = a, q = a;
  p[0] = 100;
  const r = q[0] + 1;
  q[1] = b[1] * 3;
  return `${r} ${p[1]} ${a[1]} ${sum4(a, a)} ${a.join(",")}`;
}
/** @param {Array<number>} a */
function rebind(a, o) {
  let v = a;
  const first = v[0] * 1;
  v = o.b;
  const second = v[0] * 1;
  v[2] = second + first;
  return `${first} ${second} ${o.b[2]} ${a[2]}`;
}
/** @param {Array<number>} a @param {Array<number>} e */
function undef(a, e) {
  a[0] = e[9];
  const u = a[0], w = a[1] * 2;
  a[1] = /** @type {any} */ ("str");
  return `${u} ${0 in a} ${typeof peek(a, 0)} ${w} ${peek(a, 1)} ${a[2] * 2}`;
}
export function run() {
  const out = [];
  out.push(reads(make().a));
  const o = make();
  out.push(aliasing(o.a, o.b));
  const o2 = make();
  out.push(rebind(o2.a, o2), o2.a.join(","));
  const o3 = make();
  swap(o3); out.push(o3.a[0] * 1 + o3.a[1]);
  const o4 = make();
  out.push(undef(o4.a, o4.b));
  const o5 = make(); const f = Object.freeze(o5.a);
  try { f[0] = 9; out.push("wrote"); } catch (err) { out.push(err.name); }
  out.push(f[0] * 1);
  return out.join("\n");
}
