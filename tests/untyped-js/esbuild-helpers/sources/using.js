// using declarations: disposal in reverse order, on return and on a throw.
class Res {
  constructor(n) { this.n = n; console.log("open", n); }
  [Symbol.dispose]() { console.log("close", this.n); }
}
function work() { using a = new Res(1); using b = new Res(2); console.log("working"); return a.n + b.n; }
console.log(work());
try { (() => { using c = new Res(3); throw new Error("boom"); })(); } catch (e) { console.log("caught", e.message); }
