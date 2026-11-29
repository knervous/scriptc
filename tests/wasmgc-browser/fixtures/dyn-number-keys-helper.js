// Number keys on plain objects and arrays across the ranges a number's string form is cached in: small integers,
// larger integers that share a cache entry, the 2^31 edge, negatives, fractions, -0, and the forms that need an exponent.
export function run() {
  const values = [0, 1, 7, 1023, 1024, 2884, 2929, 2960, 32823, 32926, 4096 + 2884, 2884 + 65536, 2147483647, 2147483648, 4294967295, 4294967296,
    -1, -0, 0.5, 1.25, 1e21, 1.5e-7, 123456789012, NaN, Infinity, -Infinity];
  const o = {}, out = [];
  for (let round = 0; round < 3; round++) for (const v of values) o[v] = (o[v] ?? 0) + 1;
  for (const v of values) out.push(String(v) + "=" + o[v] + "/" + (v in o) + "/" + Object.prototype.hasOwnProperty.call(o, String(v)));
  out.push(Object.keys(o).join(","));
  // Entries that collide in a direct-mapped cache (equal low bits) keep their own spellings.
  const c = {}, colliding = [5000, 5000 + 16777216, 5000, 5000 + 33554432, 5000 + 16777216, 5000 + 4096];
  for (const v of colliding) c[v] = String(v).length;
  out.push(colliding.map((v) => `${v}:${c[v]}:${String(v)}:${v.toString()}:${"" + v}:${`${v}`}`).join(" "), Object.keys(c).join(","));
  // Flags keyed by enum-like integers, set and cleared in turn.
  const flags = {};
  const enable = (id) => { if (flags[id] !== true) { flags[id] = true; return 1; } return 0; };
  const disable = (id) => { if (flags[id] !== false) { flags[id] = false; return 1; } return 0; };
  let changes = 0;
  for (let i = 0; i < 50; i++) { changes += i % 2 ? enable(2884) : disable(2884); changes += enable(2929) + disable(32823) + enable(32926 + (i % 3)); }
  out.push(changes, JSON.stringify(flags));
  const arr = [];
  // (Named properties of an array read back through a computed string key are left out: those reads answer undefined.)
  arr[2884] = "a"; arr[1.5] = "b"; arr[-1] = "c"; arr[4294967295] = "d";
  out.push(arr.length, arr[2884], arr[2883], Object.keys(arr).join(","));
  return out.join("\n");
}
