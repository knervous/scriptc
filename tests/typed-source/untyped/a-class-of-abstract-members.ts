// An abstract class of statics and abstract members that nothing extends: the program gives it literals, and a Proxy
// that forwards to them, as a worker channel does.
export {};
interface Server { getChannel<T extends object>(name: string): T }
interface Client { setChannel<T extends object>(name: string, handler: T): void }
abstract class Host {
  public static NAME = "host";
  public static getChannel(server: Server): Host { return server.getChannel<Host>(Host.NAME); }
  public static setChannel(client: Client, obj: Host): void { client.setChannel<Host>(Host.NAME, obj); }
  abstract $request(method: string, args: unknown[]): Promise<unknown>;
}
const channels = new Map<string, object>();
const client: Client = { setChannel: (name, handler) => { channels.set(name, handler); } };
Host.setChannel(client, { $request: async (method: string, args: unknown[]) => `${method}(${args.length})` });
const server: Server = { getChannel: <T extends object>(name: string) => new Proxy(Object.create(null), { get: (_t: unknown, key: PropertyKey) => (...args: unknown[]) => (channels.get(name) as any)[key](...args) }) as T };
const host = Host.getChannel(server);
host.$request("go", [1, 2]).then((r) => console.log("answer", r, typeof Host.getChannel, Host.NAME));
class Local { private readonly host: Host; constructor(host: Host) { this.host = host; } ask(): Promise<unknown> { return this.host.$request("ask", []); } }
new Local({ $request: (m) => Promise.resolve(m + "!") }).ask().then((r) => console.log(r));
