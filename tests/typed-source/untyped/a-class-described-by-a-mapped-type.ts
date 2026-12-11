// a worker's proxy: every method answers a promise; the fallback is the instance itself
type Name = (`$${string}` | `on${string}`);
type Proxied<T> = { [K in keyof T]: T[K] extends (...args: infer A) => infer R ? K extends Name ? (...args: A) => Promise<Awaited<R>> : never : never };
interface IDisposable { dispose(): void }
interface Client<T> { proxy: Proxied<T>; dispose(): void; getChannel<C extends object>(channel: string): Proxied<C> }
class Worker implements IDisposable {
  private count = 0;
  dispose(): void { this.count = -1; }
  async $ping(): Promise<string> { return "pong " + ++this.count; }
  $sum(list: number[], plus?: number): number { return list.reduce((a, b) => a + b, plus ?? 0); }
  async $words(uris: string[], word: string | undefined): Promise<{ words: string[]; duration: number } | null> { return word === undefined ? null : { words: uris.map((u) => u + word), duration: 1 }; }
}
class Sync<T extends IDisposable> implements Client<T> {
  private readonly instance: T; readonly proxy: Proxied<T>;
  constructor(instance: T) { this.instance = instance; this.proxy = this.instance as Proxied<T>; }
  dispose(): void { this.instance.dispose(); }
  getChannel<C extends object>(_channel: string): Proxied<C> { throw new Error("Not supported"); }
}
class Editor {
  private worker: Client<Worker> | null = null;
  private create(): Client<Worker> { if (!this.worker) throw new Error("workers are off"); return this.worker; }
  private local(): Sync<Worker> { return new Sync(new Worker()); }
  private async getProxy(): Promise<Proxied<Worker>> {
    try { const proxy = this.create().proxy; await proxy.$ping(); return proxy; } catch { this.worker = this.local(); return this.worker.proxy; }
  }
  async words(uris: string[], word: string | undefined): Promise<{ words: string[]; duration: number } | null> { const proxy = await this.getProxy(); return proxy.$words(uris, word); }
  async sum(list: number[]): Promise<number> { const proxy = await this.getProxy(); return proxy.$sum(list, 1); }
  async ping(): Promise<string> { return (await this.getProxy()).$ping(); }
}
const editor = new Editor();
editor.words(["a", "b"], "x").then(async (r) => { console.log(r!.words.join(), r!.duration); console.log(await editor.words([], undefined), await editor.sum([1, 2]), await editor.ping(), await editor.ping()); });
export {};
