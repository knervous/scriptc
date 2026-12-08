// @native-any-only: TypeScript functions that read `arguments`
// Functions with a rest parameter, or that read `arguments`, called by the page.
interface Relay { on(name: string, listener: (event: Event, ...args: any[]) => Promise<any> | any): void }
const say = (what: string, value: unknown): void => console.log(what, JSON.stringify(value));

// Each listener is called by the page's timers with the arguments the timer was given.
const page = { on(_name: string, listener: any) { setTimeout(listener, 0, new Event("ping"), 4, "five"); setTimeout(listener, 0, new Event("bare")); } };
const relay = (bus: Relay, name: string, listener: (event: Event, ...args: any[]) => unknown): void => {
  bus.on(name, (event, ...args) => {
    if (!event) throw new Error("no event");
    return listener(event, ...args);
  });
};
relay(page as unknown as Relay, "ping", (event, a?: number, b?: string) => { say("relayed", [event.type, a ?? "none", b ?? "none"]); });

setTimeout((first: number, ...rest: any[]) => { say("after one", [first, rest.length, ...rest]); }, 0, 1, "two", { three: 3 });
setTimeout((...all: any[]) => { say("all", all); }, 0, 1, 2);
setTimeout((first: number, ...rest: any[]) => { say("none", [first, rest]); }, 0, 1);
setTimeout((first: number, ...rest: number[]) => { say("numbers", [first, rest]); }, 0, 1, 2, 3);
setTimeout(function (this: unknown, first: number) { say("arguments", [first, arguments.length, arguments[1]]); }, 0, 1, "second");
setTimeout(function () { say("no arguments", arguments.length); }, 0);
export {};
