// Numeric fields by initializer (level, ticks) and by constructor assignment (scale).
export class Meter {
  level = 0;
  ticks = 0;
  constructor(scale) { this.scale = scale * 1; this.peak = -1; }
  add(by) { this.level += by * this.scale; this.ticks++; if (this.level > this.peak) this.peak = this.level; return this; }
  undo() { this.ticks--; this.level -= 1; return this; }
  report() { return `${this.level}/${this.ticks}/${this.peak}`; }
  get version() { return this.ticks; }
}
const show = (v) => typeof v === "bigint" ? `${v}n` : typeof v === "string" ? JSON.stringify(v) : Object.is(v, -0) ? "-0" : typeof v === "object" && v !== null ? JSON.stringify(v) : String(v);
export function run(out) {
  const m = new Meter(1);
  const cells = [["3"], ["abc"], [undefined], [null], [true], [7n], [{ n: 1 }], [-0], [NaN]];
  for (const [v] of cells) {
    m.add(1);
    m.level = v;
    m.ticks = v;
    m.scale = v;
    out(`${show(m.level)} ${typeof m.level} ${show(m.ticks)} ${show(m.version)} ${JSON.stringify({ level: m.level, ticks: m.ticks }, (k, x) => typeof x === "bigint" ? String(x) : x)} ${m.level === v} ${Object.is(m.scale, v)}`);
    m.level = 0; m.ticks = 0; m.scale = 1;
    m.add(2);
    out(`${m.report()} ${typeof m.level}`);
  }
  let calls = 0;
  const odd = { valueOf() { calls++; return 4; } };
  m.scale = odd;
  m.add(1);
  out(`${m.report()} ${calls} ${m.scale === odd}`);
  m.undo().undo();
  out(`${m.report()}`);
  m.ticks = "5";
  m.undo();
  out(`${m.report()} ${typeof m.ticks}`);
  m.peak = "high";
  m.add(1);
  out(`${m.report()} ${typeof m.peak}`);
  m.ticks = 9n;
  out(`${show(m.ticks)} ${typeof m.ticks} ${show(m.version)}`);
}
