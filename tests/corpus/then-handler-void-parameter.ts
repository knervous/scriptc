// A promise that settles with nothing hands its then handler undefined, however the handler's parameter is written.
const log = (label: string, value: unknown): void => console.log(label, value === undefined);
async function done(): Promise<void> {}
async function fails(): Promise<void> { throw new Error("no"); }
function named(value: void): number { log("named", value); return 1; }
function wide(value: string | void): string { return value === undefined ? "nothing" : value; }
async function each<T>(promise: Promise<T>, use: (value: T) => void): Promise<void> { await promise.then((value) => use(value)); }
class Panel { shown(value: void): void { log("method", value); } }

async function main(): Promise<void> {
  await done().then((value) => log("arrow", value));
  await done().then(function (value) { log("function", value); });
  await done().then((value: void) => log("annotated", value));
  await done().then((value: undefined | void) => log("either", value));
  await done().then(async (value) => { log("async", value); });
  console.log(await done().then(named), await done().then(wide));
  await done().then(new Panel().shown);
  await fails().catch(() => console.log("caught")).then((value) => log("after catch", value));
  await done().finally(() => console.log("finally")).then((value) => log("after finally", value));
  await Promise.resolve().then((value) => log("empty", value));
  await Promise.resolve(undefined).then((value) => log("undefined", value));
  await new Promise<void>((resolve) => resolve()).then((value) => log("constructed", value));
  await Promise.race([done()]).then((value) => log("race", value));
  log("chained", await done().then((value) => value));
  await each(done(), (value) => log("generic", value));
}
main();
