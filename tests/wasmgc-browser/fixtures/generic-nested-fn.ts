// Generic function declarations nested in a function (a UI renderer: `sample<T>(values: T[], value: T)`,
// `serialize<T>(operation: () => Promise<T>)`, `withHitTestingOnOutput<T>(run: () => T)` inside createRuntime): each
// instantiation the enclosing function calls is its own closure over the enclosing frame. Calls from nested closures,
// a call above the declaration (hoisting), and a state the instances share. Same output as Node.
interface Outcome { kind: string; ms: number }
function createRuntime(label: string) {
  let lifecycle: Promise<void> = Promise.resolve();
  let calls = 0;
  const outcomes: Outcome[] = [];
  const sizes: number[] = [];
  const early = withState(() => label.length); // hoisted: called above its declaration
  function sample<T>(values: T[], value: T) {
    if (values.length === 3) values.shift();
    values.push(value);
    calls++;
  }
  function serialize<T>(operation: () => Promise<T>): Promise<T> {
    const result = lifecycle.then(operation);
    lifecycle = result.then(() => undefined, () => undefined);
    return result;
  }
  function withState<T>(run: () => T): T {
    calls++;
    return run();
  }
  return {
    early,
    record(kind: string, ms: number) { sample(outcomes, { kind, ms }); sample(sizes, ms * 2); },
    count: () => serialize(async () => calls),
    name: () => serialize(async () => `${label}:${outcomes.map((o) => o.kind).join(",")}`),
    idle: () => serialize(async () => {}),
    sum: () => withState(() => sizes.reduce((a, b) => a + b, 0)),
    flag: () => withState(() => outcomes.length > 2),
  };
}
async function main() {
  const rt = createRuntime("glass");
  console.log("early", rt.early);
  for (const [k, ms] of [["a", 1], ["b", 2], ["c", 3], ["d", 4]] as [string, number][]) rt.record(k, ms);
  console.log("sum", rt.sum(), "flag", rt.flag());
  const [count, name] = await Promise.all([rt.count(), rt.name()]);
  await rt.idle();
  console.log("count", count, "name", name);
}
main();
