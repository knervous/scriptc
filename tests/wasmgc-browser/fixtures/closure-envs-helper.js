// Chained scope environments in untyped JavaScript (closure-envs-chain.ts): the same shapes over dyn values.
export function untypedChains() {
  var out = [];
  function level1(a) {
    var x = a * 10;
    function level2(b) {
      var y = b + x;
      return {
        bump: function () { x += 1; y += 100; return x + y; },
        read: function () { return a + "/" + x + "/" + y; },
        setX: function (v) { x = v; },
      };
    }
    return { level2: level2, peekX: function () { return x; } };
  }
  var l1 = level1(2), p = l1.level2(5), q = l1.level2(7);
  out.push(p.read(), q.read(), p.bump(), q.read());
  p.setX(-5);
  out.push(l1.peekX(), q.read(), p.bump(), l1.peekX());
  // An IIFE over only its creator's captures (the row shape), and per-iteration closures in it.
  function row(r, pick) {
    var id = r.id;
    return (function () {
      var el = "row" + id, fns = [];
      for (let i = 0; i < 2; i++) { const k = i + id; fns.push(function () { return pick(k) + el + r.label; }); }
      fns.push(function (s) { el = s; r.label = String(s).toUpperCase(); });
      return fns;
    })();
  }
  var rs = [row({ id: 1, label: "a" }, function (k) { return "p" + k; }), row({ id: 5, label: "b" }, function (k) { return "q" + k; })];
  out.push(rs[0][0](), rs[0][1](), rs[1][0]());
  rs[0][2]("z");
  out.push(rs[0][0](), rs[0][1](), rs[1][1]());
  // Recursion and identity.
  var acc = [];
  (function rec(d) { var here = "d" + d; acc.push(function () { return here + d; }); here += "!"; if (d) rec(d - 1); })(2);
  out.push(acc.map(function (f) { return f(); }).join(""));
  function maker() { var c = 0; return function () { return function () { return ++c; }; }; }
  var mk = maker(), f1 = mk(), f2 = mk();
  out.push(f1 === f1, f1 === f2, f1(), f2(), f1());
  // `arguments` in a function whose parameters are captured, and a default parameter closing over an earlier one.
  function withArguments(x, y, get = function () { return x; }) {
    var sum = function () { return x + y; };
    x = 10;
    return [sum(), get(), arguments.length, arguments[0], arguments[1]].join(",");
  }
  out.push(withArguments(1, 2), withArguments("a", "b", function () { return "g"; }));
  return out.join(" ");
}
