// A generator function called with a receiver: its body, which runs at each next(), reads the receiver the generator
// was made with, directly and through an arrow. An async arrow inside a function reads the function's receiver after
// an await.
function* names() {
  yield "gen " + this.name;
  const arrow = () => this.name;
  yield "gen arrow " + arrow();
}

function asyncArrow() {
  const run = async () => { await null; return "async arrow " + this.name; };
  return run();
}

export async function run() {
  const o = { name: "o", names, asyncArrow };
  const t = { name: "t" };
  return [...o.names()].join(" | ") + " / " + [...names.call(t)].join(" | ") + " / " + await o.asyncArrow();
}
