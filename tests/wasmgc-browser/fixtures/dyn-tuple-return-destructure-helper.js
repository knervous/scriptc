// Functions that return a fresh array literal, destructured at once by their callers.
function rotate(x, y, a) {
  const c = Math.cos(a), s = Math.sin(a);
  return [x * c - y * s, x * s + y * c];
}
function quad(x, y, z) {
  const h = x * 0.5;
  return [h + y, h - y, z * 2, x + y + z];
}
function mixed(v) {
  return [v, String(v) + "!", v === undefined, [v]];
}
function noisy(log, v) {
  log.push("body " + v);
  return [v, v + 1, v + 2];
}
function notOnlyDecls(v) {
  if (v > 1) return [v, -v];
  return [0, 0];
}
// Not plain function declarations, or not a fresh literal: the call and its array stay as they were.
let rebound = function (x) { const h = x * 2; return [h, h + 1]; };
const arrow = (x) => { const h = x * 3; return [h, h + 1]; };
function negate(x) { return [x, -x]; }
const shared = [7, 8];
function sharedArray() { return shared; }
let calls = 0;
function counted(v) {
  const n = ++calls;
  return [v, n];
}

export function run(print) {
  const [rx, ry] = rotate(1, 0, Math.PI / 3);
  print(`rotate ${rx.toFixed(6)} ${ry.toFixed(6)}`);
  let sum = 0;
  for (let i = 0; i < 4; i++) {
    const [a, b, c, d] = quad(i, i * 0.25, 3 - i);
    sum += a * 1 + b * 10 + c * 100 + d * 1000;
    if (i === 2) { const [p, q] = quad(a, b, c); print(`nested ${p} ${q}`); }
  }
  print(`sum ${sum}`);
  // Fewer bindings than elements, a hole, defaults that fire and that do not.
  const [first] = quad(2, 1, 0);
  const [, second] = quad(2, 1, 0);
  const [m0, m1, m2 = "default", m3, m4 = "past the end"] = mixed(undefined);
  print(`partial ${first} ${second} ${m0} ${m1} ${m2} ${JSON.stringify(m3)} ${m4}`);
  const [n0, n1, n2, n3] = mixed("s");
  print(`mixed ${n0} ${n1} ${n2} ${n3.length} ${typeof n3}`);
  // Arguments and the body evaluate in order, once.
  const log = [];
  const [o0, o1, o2] = noisy(log, (log.push("arg"), 5));
  print(`order ${log.join(",")} ${o0} ${o1} ${o2}`);
  const [k0, k1] = counted(7), [k2, k3] = counted(8);
  print(`counted ${k0} ${k1} ${k2} ${k3} ${calls}`);
  // Odd arguments: strings, undefined, missing.
  const [s0, s1] = rotate("2", "0", 0);
  const [u0, u1] = rotate(undefined, 1, 0);
  const [w0, w1, w2, w3] = quad(1);
  print(`odd ${s0} ${s1} ${u0} ${u1} ${w0} ${w1} ${w2} ${w3}`);
  const [e0, e1] = notOnlyDecls(3), [f0, f1] = notOnlyDecls(0);
  print(`branches ${e0} ${e1} ${f0} ${f1}`);
  const [r0, r1] = rebound(2), [r2, r3] = arrow(2);
  rebound = negate;
  const [r4, r5] = rebound(2);
  print(`bindings ${r0} ${r1} ${r2} ${r3} ${r4} ${r5}`);
  const [t0, t1] = sharedArray();
  shared[0]++;
  const [t2, t3] = sharedArray();
  print(`shared ${t0} ${t1} ${t2} ${t3} ${shared[0]}`);
  // An exception in the body propagates from the call, before any binding.
  let caught = "none";
  try { const [z0] = rotate(1n, 0, 0); caught = String(z0); } catch (e) { caught = e instanceof TypeError ? "TypeError" : String(e); }
  print(`throws ${caught}`);
  const [h0, h1] = rotate(0, 1, 0);
  print(`last ${h0} ${h1}`);
}
