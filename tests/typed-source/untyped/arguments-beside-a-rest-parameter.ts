// `arguments` in a method with a rest parameter: both kinds of parameter, in one list.
class Log {
  lines: string[] = [];
  error(message: string | Error, ...args: unknown[]): void {
    const array = Array.prototype.slice.call(arguments);
    if (message instanceof Error) array[0] = message.message;
    this.lines.push(`${arguments.length} ${array.join()} ${args.length}`);
  }
}
const log = new Log();
log.error("plain"); log.error("two", 1, { toString: () => "o" }); log.error(new Error("bad"), null);
console.log(log.lines.join(" | "));
