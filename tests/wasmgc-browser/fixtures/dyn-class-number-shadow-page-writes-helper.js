export class Meter {
  n;
  constructor(n) { this.n = n; }
  bump(by) { this.n += by; return this; }
  put(v) { this.n = Math.abs(v); return this; }
  twice() { return this.n * 2; }
  is(v) { return this.n === v; }
}
