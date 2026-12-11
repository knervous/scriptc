// A Proxy's handler held in a variable first, with a target made without a prototype: the traps answer reads of
// names the program never declared, and the target keeps what they stored.
export {};
class Channel {
  sent: string[] = [];
  send(name: string, args: unknown[]): string { this.sent.push(name); return `${name}(${args.join(",")})`; }
  proxy<T extends object>(): T {
    const handler = {
      get: (target: Record<PropertyKey, unknown>, name: PropertyKey) => {
        if (typeof name === "string" && !target[name]) {
          if (name.charCodeAt(0) === 36) target[name] = (...args: unknown[]) => this.send(name, args);
          else if (name.startsWith("on")) target[name] = `event ${name}`;
        }
        return target[name];
      },
    };
    return new Proxy(Object.create(null), handler);
  }
}
interface Remote { $add(a: number, b: number): string; onChange: string; other: unknown }
const channel = new Channel();
const remote = channel.proxy<Remote>();
console.log(remote.$add(1, 2), remote.$add(3, 4), remote.onChange, remote.other);
console.log(channel.sent.join(" "), typeof remote.$add);
