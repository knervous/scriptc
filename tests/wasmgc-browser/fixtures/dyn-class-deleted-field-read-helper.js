export class Counter {
  n = 1;
  read() { return this.n; }
}
function remove(o, k) { return delete o[k]; }
export function run() {
  const c = new Counter();
  remove(c, "n");
  return `${"n" in c} ${c.read()}`;
}
