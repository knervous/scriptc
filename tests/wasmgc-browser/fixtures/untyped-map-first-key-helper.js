class Cache {
  constructor(max) { this.max = max; this.map = new Map(); }
  set(k, v) {
    if (this.map.size >= this.max) this.map.delete(this.map.keys().next().value);
    this.map.set(k, v);
  }
}
export function run() {
  const m = new Map([["a", 1], ["b", 2]]);
  console.log(m.keys().next().value, m.values().next().value);
  m.delete(m.keys().next().value);
  console.log(m.size, m.keys().next().value, m.values().next().value);
  console.log(new Map().keys().next().value, new Map().values().next().value);
  const c = new Cache(2);
  for (const k of ["x", "y", "z"]) c.set(k, k + k);
  console.log([...c.map.keys()].join(), c.map.values().next().value);
}
