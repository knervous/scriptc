// @known-defect(engine): a Promise<string> held in a Promise<string | undefined> slot settles a value the engine model does not read back as the compiled string ("value from JavaScript is not the expected compiled object")
// A Promise<string> awaited through a Promise<string | undefined> slot, and Promise.race over string promises into one:
// the string-backed union reads the settled string (it printed the dyn string box). Same output as Node.
const delay = (ms: number, v: string): Promise<string> => new Promise((r) => setTimeout(() => r(v), ms));
async function main() {
  const p: Promise<string | undefined> = delay(1, "done");
  const v = await p;
  console.log("plain", v);
  const q: Promise<string | undefined> = Promise.race([delay(1, "raced")]);
  console.log("one", await q);
  const r: Promise<string | undefined> = Promise.race([delay(1, "two"), delay(5, "x")]);
  console.log("two", await r);
}
main();
