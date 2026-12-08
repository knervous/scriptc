// An async function returns a promise or a plain value (`cond ? read() : null`), and a generic method awaits a Promise<void>.
interface Shelf { has(title: string): Promise<boolean>; text(title: string): Promise<string>; bytes(title: string): Promise<Uint8Array> }
const shelf: Shelf = {
  has: async (t) => t !== "no",
  text: async (t) => `text ${t}`,
  bytes: async (t) => { if (t === "bad") throw new Error("unreadable"); return new Uint8Array([t.length]); },
};
interface Desk { page(title: string): Promise<string | null>; scan(title: string): Promise<Uint8Array | null> }
const desk: Desk = {
  page: async (title) => ((await shelf.has(title)) ? shelf.text(title) : null),
  scan: async (title) => ((await shelf.has(title)) ? shelf.bytes(title) : null),
};
async function pick(title: string): Promise<string | null> {
  if (title === "x") return null;
  return (await shelf.has(title)) ? shelf.text(title) : null;
}
class Queue {
  depth = 0;
  notes: string[] = [];
  async run<T>(job: (queue: Queue) => Promise<T>): Promise<T> {
    const outer = this.depth++ === 0;
    let state = "failed";
    try {
      const result = await job(this);
      state = "done";
      return result;
    } finally {
      this.depth--;
      if (outer) this.notes.push(state);
    }
  }
}
async function main(): Promise<void> {
  console.log(await desk.page("a"), await desk.page("no"), (await desk.scan("abc"))?.[0], (await desk.scan("no")) === null, await pick("q"), await pick("x"));
  try { await desk.scan("bad"); } catch (e) { console.log((e as Error).message); }
  const queue = new Queue();
  const n = await queue.run(async () => 4);
  await queue.run(async (q) => { q.notes.push("void"); });
  const nested = await queue.run(async (q) => q.run(async () => "in"));
  await queue.run<void>(async () => { throw new Error("no"); }).catch((e: unknown) => { queue.notes.push((e as Error).message); });
  console.log(n, nested, queue.notes.join());
}
void main();
