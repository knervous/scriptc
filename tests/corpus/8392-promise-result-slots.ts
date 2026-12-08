// A function whose promise carries one type, called through a slot that promises another.
const text = async (): Promise<string> => "text";
const flag = async (on: boolean): Promise<boolean> => !on;
const row = async (): Promise<{ id: number; name: string }> => ({ id: 1, name: "one" });
const nothing = async (): Promise<undefined> => undefined;
const fails = async (): Promise<string> => { throw new Error("refused"); };

const jobs: (() => Promise<unknown>)[] = [text, () => flag(false), row];
async function settle(job: () => Promise<unknown>): Promise<string> {
  try {
    const value = await job();
    return typeof value === "object" ? JSON.stringify(value) : `${typeof value} ${String(value)}`;
  } catch (error) {
    return `failed ${error instanceof Error ? error.message : "?"}`;
  }
}
async function done(job: () => Promise<void>): Promise<string> { await job(); return "done"; }
async function named(job: () => Promise<{ name: string }>): Promise<string> { return (await job()).name; }

for (const job of [...jobs, fails]) console.log(await settle(job));
console.log(await done(nothing), await named(row));
