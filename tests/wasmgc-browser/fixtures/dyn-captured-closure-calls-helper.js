// Calls through function bindings that closures capture (dyn-captured-closure-calls.ts).
export function countdown(n) {
  const marks = [];
  function down(k) { marks.push(k); if (k > 0) again(k - 1); }
  function again(k) { down(k); }
  const start = () => { down(n); return marks.join(","); };
  return start();
}

export function rebound() {
  let choose = () => "first";
  const ask = () => choose();
  const answers = [ask()];
  const swap = () => { choose = () => "second"; };
  swap();
  answers.push(ask());
  return answers.join(",");
}

export function hoistedLater() {
  const early = () => later(2);
  const value = early();
  function later(x) { return x * 3; }
  return value;
}

export function nestedLevels() {
  function leaf(x) { return `leaf${x}`; }
  const middle = () => { const inner = (y) => leaf(y + 1); return inner(1); };
  return middle();
}

export function throwsThrough() {
  function fail(why) { throw new TypeError(`no ${why}`); }
  const run = () => fail("way");
  try { run(); } catch (e) { return `${e.name}: ${e.message}`; }
  return "unreachable";
}
