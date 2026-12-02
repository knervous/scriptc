// @native-only: the handler's mixed result is held untyped and adopted under native dyn
// A `.then` handler answering a promise on one path and a plain value on the other (a UI renderer's device teardown:
// `idle.then(outcome => outcome.kind === "rejected" ? loss : outcome)`): the derived promise adopts either, as
// JavaScript does. Same output as Node.
type IdleOutcome = { kind: "completed" } | { kind: "rejected"; message: string } | { kind: "device-lost"; reason: string };
async function teardown(fail: boolean): Promise<string> {
  const loss = new Promise<IdleOutcome>((resolve) => setTimeout(() => resolve({ kind: "device-lost", reason: "destroyed" }), 5));
  const idle = Promise.resolve().then((): IdleOutcome => (fail ? { kind: "rejected", message: "boom" } : { kind: "completed" }));
  const completion = Promise.race([idle.then((outcome) => (outcome.kind === "rejected" ? loss : outcome)), loss]);
  const settled = await completion;
  return settled.kind;
}
async function main() {
  console.log(await teardown(false), await teardown(true));
}
main();
