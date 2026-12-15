// A call whose `any` result the program throws away (an expression statement, `void`, the left of a comma, a for
// loop's update) carries no value anywhere, so the trap passes it. The same result kept is a site.
const tools: object = { ping(): number { return 1; } };
const ping: unknown = Reflect.get(tools, "ping");
if (typeof ping === "function") {
  ping();
  void ping();
  const n = (ping(), 2);
  for (let i = 0; i < 1; ping(), i++) console.log(i);
  const kept = ping();
  console.log(n, kept);
}
