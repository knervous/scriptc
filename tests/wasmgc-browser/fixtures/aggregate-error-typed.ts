// @native-only: typed code constructs the page's AggregateError only under native dyn (the engine model has no lowering)
// `new AggregateError(...)` in typed code (a UI renderer's animation restore: `throw new AggregateError([error, cleanup],
// "...")`, and a collected `errors` array): thrown, caught and read as an Error. Same output as Node.
function restore(fail: boolean): void {
  const errors: unknown[] = [];
  for (const id of ["a", "b"]) if (fail) errors.push(new Error(`restore ${id}`));
  if (errors.length) throw new AggregateError(errors, "Animation ownership restoration failed");
}
function acquire(): void {
  try {
    throw new Error("acquire");
  } catch (error) {
    try { throw new TypeError("restoreSource"); }
    catch (cleanup) { throw new AggregateError([error, cleanup], "Animation acquisition and restoration failed"); }
  }
}
restore(false);
console.log("restored");
for (const run of [() => restore(true), acquire]) {
  try { run(); } catch (e) {
    const error = e as Error;
    console.log(error.name, error.message, e instanceof Error);
  }
}
