// a generic method read as an untyped value keeps every argument
class Commands {
  readonly ran: string[] = [];
  execute<T, TS extends unknown[] = []>(id: string, ...args: TS): Promise<T | undefined> { this.ran.push(id + args.length); return Promise.resolve(args[0] as T | undefined); }
}
const commands = new Commands(), loose: any = commands;
loose.execute("a", 1, 2).then((x: unknown) => console.log(x));
const { execute } = loose; execute.call(commands, "b", "text").then((x: unknown) => console.log(x, commands.ran.join()));
function pick<T extends { n: number }>(list: T[], at = 0): T { return list[at]; }
const pickAny: any = pick, item = { n: 1, extra: "kept" };
console.log(pickAny([item]) === item, pickAny([item]).extra);
export {};
