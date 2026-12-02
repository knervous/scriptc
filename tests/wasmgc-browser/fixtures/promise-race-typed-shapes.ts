// @known-defect(engine): a Promise<string> held in a Promise<string | undefined> slot settles a value the engine model does not read back as the compiled string ("value from JavaScript is not the expected compiled object")
// Promise.race in typed code, the shapes of a UI renderer: an engine promise against a Promise<never>
// cancellation that rejects, a Promise.all against a timeout with a destructured result, void work against a timer, a caught
// preparation (Promise<unknown>) against an untyped timer promise, work against a Promise<never> rejecting on a
// deadline, and .then(onFulfilled, onRejected). Same output as Node.
interface Engine { name: string }
const delay = <T>(ms: number, value: T): Promise<T> => new Promise((resolve) => setTimeout(() => resolve(value), ms));
async function main() {
  let abortEngineWait = (): void => {};
  const cancelled = new Promise<never>((_, reject) => {
    abortEngineWait = () => { reject(new Error("Admission cancelled")); };
  });
  cancelled.catch(() => undefined);
  const enginePending: Promise<Engine> = delay(5, { name: "gpu" });
  const engine = await Promise.race([enginePending, cancelled]);
  console.log("engine", engine ? engine.name : "none");
  const raced = Promise.race([delay(20, { name: "late" }), cancelled]);
  abortEngineWait();
  try { await raced; } catch (error) { console.log("cancelled", (error as Error).message); }

  const compilation: Promise<number> = delay(1, 7);
  const scope: Promise<string | null> = new Promise((resolve) => setTimeout(() => resolve(null), 2));
  const timeout = new Promise<"timeout">((resolve) => setTimeout(() => resolve("timeout"), 50));
  await Promise.race([Promise.all([scope, compilation]), timeout]).then((result) => {
    if (result === "timeout") console.log("timed out");
    else { const [error, value] = result; console.log("compiled", error, value); }
  });

  const pending = new Promise<never>(() => {});
  const submitted: Promise<void> = new Promise<void>((resolve) => setTimeout(resolve, 30));
  await Promise.race([submitted, pending, new Promise<void>((resolve) => setTimeout(resolve, 5))]);
  console.log("submitted or timer");

  const preparation: Promise<number> = Promise.reject(new Error("prep failed"));
  const waited = await Promise.race([preparation.catch(() => undefined), new Promise((resolve) => setTimeout(resolve, 5))]);
  console.log("prepared", waited);

  let timer: ReturnType<typeof setTimeout> | undefined;
  const building: Promise<string> = delay(50, "built");
  try {
    await Promise.race([building, new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("deadline")), 5); })]);
  } catch (error) {
    console.log("build", (error as Error).message);
  } finally {
    clearTimeout(timer);
  }
  await Promise.race([delay(1, "done"), delay(9, 0).then(() => undefined)]).then((v) => console.log("released", v), (e) => console.log("error", e));
}
main();
