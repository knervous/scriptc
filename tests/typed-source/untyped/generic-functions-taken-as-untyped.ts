// `(new () => T) | Made<any>` has no layout for an interface with two classes, so that call's T is untyped; `Id<T>` then
// takes an Id made with any argument.
class Id<T> { readonly name: string; of: T | undefined; constructor(name: string) { this.name = name; } }
class Made<T> { readonly value: T; constructor(value: T) { this.value = value; } }
interface ILog { readonly name: string; add(line: string): number }
class Log implements ILog { readonly lines: string[] = []; readonly name = "log"; add(line: string): number { return this.lines.push(line); } }
class Quiet implements ILog { readonly name = "quiet"; add(): number { return 0; } }
const known: string[] = [];
function register<T>(id: Id<T>, make: (new (...args: any[]) => T) | Made<any>): void {
  id.of = make instanceof Made ? make.value : new make();
  known.push(id.name);
}
const log = new Id<ILog>("log"), quiet = new Id<ILog>("quiet");
register(log, Log);
register(quiet, new Made(new Quiet()));
console.log(known.join(), log.of!.name, log.of!.add("a"), log.of!.add("b"), quiet.of!.name, quiet.of!.add("c"), log.of instanceof Log);
export {};
