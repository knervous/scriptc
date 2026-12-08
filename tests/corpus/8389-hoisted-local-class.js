// A function declared in a body may construct a class the same body declares further down, and may be named before that
// class by another function: both functions exist from the start of the body, the class from its own line.
function make(name) {
  function init(made) { made.by = build; return made; }
  let early = "";
  try { build(); } catch (error) { early = error.name; }
  class Local { constructor() { this.name = name; } shout() { return this.name + "!"; } }
  function build() { return init(new Local()); }
  return { build, early, Local };
}
const { build, early, Local } = make("a");
const made = build();
console.log(made.name, made.shout(), made.by === build, early, made instanceof Local, new Local().name, Local.name);
console.log(make("b").build().name);
