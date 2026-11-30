export function run() {
  var log = [];
  var counter = {
    n: 1,
    label: "c",
    get() { return this.n; },
    inc(by) { this.n = this.n + by; return this; },
    twice() { this.inc(1); this.inc(1); return this.get(); },
    describe: function () { return this.label + ":" + this.n; },
    later() { var self = this; var f = () => this.n + self.n; return f(); },
    nested() { var inner = { n: 100, get() { return this.n; } }; return inner.get() + this.get(); },
  };
  log.push(counter.get(), counter.inc(2).n, counter.twice(), counter.describe(), counter.later(), counter.nested());
  var other = { n: 40, label: "o" };
  log.push(counter.get.call(other), counter.describe.apply(other, []), counter.inc.call(other, 2).n, other.n);
  var bound = counter.get.bind(other);
  log.push(bound());
  var extracted = counter.describe;
  try { log.push(extracted()); } catch (e) { log.push("threw:" + (e instanceof TypeError)); }
  counter.label = "d";
  log.push(counter["describe"](), counter.n);
  return log.join(",");
}
