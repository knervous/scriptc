// A handler registry typed by an untyped rest (`...args: any[]`), its handlers with fewer, more and precise parameters,
// and an options type made from an untyped function's parameter (`Omit<any, "class">`).
interface Sent { sender: string }
type Handler = (event: Sent, ...args: any[]) => unknown;
const typed = new Map<string, Handler>();
const loose = new Map<string, (event: any, ...args: any[]) => unknown>();
const handle = (channel: string, listener: Handler): void => { typed.set(channel, listener); };
const forward = (channel: string, listener: (event: any, ...args: any[]) => unknown): void => {
  loose.set(channel, (event, ...args) => listener(event, ...args));
};
type Options = Omit<any, "class">;
const size = (options?: Options, extra?: string): string => `${options?.size ?? "md"}${extra ?? "-"}`;

export async function handled(): Promise<string> {
  let ran = 0;
  handle("upper", (event, name: string) => `${event.sender}${name.toUpperCase()}`);
  handle("none", () => { ran++; });
  handle("async", async (event, name: string, count: number) => ({ who: event.sender, text: name.repeat(count) }));
  forward("upper", (event, name: string) => `${event.sender}${name.toUpperCase()}`);
  forward("none", () => { ran++; });
  forward("pass", async (_event, name: string, payload: unknown) => ({ name, payload }));
  forward("options", async (_event, options: { bake: boolean; zone: string }) => `${options.zone}${options.bake}`);
  forward("bytes", async (_event, name: string) => new Uint8Array([name.length]));
  const event: Sent = { sender: "page" };
  const out: unknown[] = [size(), size({ size: "lg" }, "x"), typed.get("upper")!(event, "a"), typed.get("none")!(event), await typed.get("async")!(event, "ab", 2),
    loose.get("upper")!(event, "b"), loose.get("none")!(event, 1, 2), await loose.get("pass")!(event, "c", { deep: [1, 2] }), await loose.get("options")!(event, { bake: true, zone: "z" })];
  return `${JSON.stringify(out)} ${ran} ${(await loose.get("bytes")!(event, "four") as Uint8Array)[0]}`;
}
