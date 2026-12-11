// A value of a type mapped from a class (`Proxied<Worker>`, whose methods answer promises, made by a Proxy) is no instance
// of the class: an interface it is given for is untyped, and takes the class's instances as well.
export {};
type Proxied<T> = { [K in keyof T]: T[K] extends (...args: infer A) => infer R ? (K extends `$${string}` ? (...args: A) => Promise<Awaited<R>> : never) : never };
interface ISyncServer { $acceptNewModel(name: string): void; $acceptRemoved(name: string): void }
class Worker implements ISyncServer {
  names: string[] = [];
  $acceptNewModel(name: string): void { this.names.push(name); }
  $acceptRemoved(name: string): void { this.names = this.names.filter((n) => n !== name); }
  $count(): number { return this.names.length; }
}
class Server implements ISyncServer {
  $acceptNewModel(name: string): void { console.log("server", name); }
  $acceptRemoved(name: string): void { console.log("server drops", name); }
}
class SyncClient {
  private readonly proxy: ISyncServer;
  constructor(proxy: ISyncServer) { this.proxy = proxy; }
  sync(name: string): void { this.proxy.$acceptNewModel(name); }
  drop(name: string): void { this.proxy.$acceptRemoved(name); }
}
function remote<T extends object>(target: T): Proxied<T> {
  return new Proxy(Object.create(null), {
    get: (_target: unknown, key: PropertyKey) => async (...args: unknown[]) => { console.log("sent", String(key), args.join()); return (target as any)[key](...args); },
  });
}
const worker = new Worker();
const proxy = remote(worker);
const client = new SyncClient(proxy);
client.sync("a");
client.sync("b");
new SyncClient(new Server()).sync("c");
new SyncClient(worker).drop("a");
setTimeout(() => proxy.$count().then((n) => console.log("counted", n, worker.names.join())), 0);
