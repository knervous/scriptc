// A parameter declared void, or of a type parameter bound to void, takes whatever untyped code gives it, as JavaScript
// does: `run(payload || {})` into an action whose arguments are `void`.
export {};
abstract class Command { abstract run(editor: string, args: any): string }
abstract class Action<T> extends Command {
  run(editor: string, args: T): string { return this.invoke(editor, args); }
  abstract invoke(editor: string, args: T): string;
}
class FoldAll extends Action<void> {
  invoke(editor: string, args: void): string { return "fold all in " + editor + ", given " + typeof (args as unknown); }
}
class FoldLevel extends Action<{ level: number }> {
  invoke(editor: string, args: { level: number }): string { return "fold to " + args.level + " in " + editor; }
}
const trigger = (command: Command, payload: unknown): string => command.run("main", payload || {});
console.log(trigger(new FoldAll(), undefined));
console.log(trigger(new FoldLevel(), { level: 2 }));
console.log(new FoldAll().run("side", undefined));
function ignore(value: void): string { return typeof (value as unknown); }
const call: any = ignore;
console.log(call({}), call(3), ignore(), ignore(undefined));
