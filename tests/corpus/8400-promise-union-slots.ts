// A promise goes into a nullable slot of a promise of unknown, and awaiting that slot gives unknown.
const wait = async (): Promise<void> => { for (let i = 0; i < 5; i++) await null; };
class Stage {
  #busy: Promise<unknown> = Promise.resolve();
  log: string[] = [];
  dress(name: string): Promise<void> {
    const next = this.#busy.then(async () => { await wait(); this.log.push(name); });
    this.#busy = next.catch(() => undefined);
    return next;
  }
  get idle(): Promise<unknown> { return this.#busy; }
}
let pending: Promise<unknown> | null = null;
let last: Promise<unknown> | undefined;
async function load(): Promise<void> { await wait(); console.log("loaded"); }
function once(): Promise<unknown> { return (pending ??= load()); }
function held(): void { last = load(); }
const stage = new Stage();
void stage.dress("a"); void stage.dress("b");
console.log(await stage.idle, stage.log.join());
console.log(await once(), await once());
held(); console.log(await last);
