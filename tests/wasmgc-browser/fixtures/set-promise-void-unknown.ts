// A Set<Promise<void>> handed to a function taking ReadonlySet<Promise<unknown>> that re-reads it live while it waits
// (a UI renderer's instrument pass: `settledAll(retirements)` resolves once every promise in the set has settled, including
// fences added while it waits). The callee sees the same set, so the late addition is waited for too.
async function settledAll(pending: ReadonlySet<Promise<unknown>>): Promise<void> {
  for (let seen = new Set<Promise<unknown>>(); [...pending].some((entry) => !seen.has(entry));) {
    const round = [...pending];
    await Promise.all(round.map((entry) => entry.then(() => undefined, () => undefined)));
    seen = new Set([...seen, ...round]);
  }
}
const log: string[] = [];
const retirements = new Set<Promise<void>>();
const fence = (name: string, ms: number): Promise<void> => new Promise<void>((resolve) => setTimeout(() => { log.push(name); resolve(); }, ms));
retirements.add(fence("a", 5));
const done = settledAll(retirements).then(() => log.push("released"));
retirements.add(fence("b", 20));
void done.then(() => console.log(log.join(","), retirements.size));
