// Calls that choose an overload of a generic function.
interface Closable { close(): void }
class Door implements Closable { constructor(name: string) { this.name = name; } name: string; open = true; close(): void { this.open = false; } }

function closeAll<T extends Closable>(one: T): T;
function closeAll<T extends Closable>(one: T | undefined): T | undefined;
function closeAll<T extends Closable, A extends Iterable<T> = Iterable<T>>(all: A): A;
function closeAll<T extends Closable>(arg: T | Iterable<T> | undefined): any {
  if (arg === undefined) return undefined;
  if (Symbol.iterator in arg) { for (const one of arg) one.close(); return Array.isArray(arg) ? arg : arg; }
  arg.close();
  return arg;
}
const a = new Door("a"), b = new Door("b"), c = new Door("c");
const list = [b, c];
console.log(closeAll(a) === a, a.open, closeAll(list) === list, b.open, c.open, closeAll(undefined));

function pick<T>(from: T[], at: number): T;
function pick<T>(from: T[], at: number, more: number): T[];
function pick<T>(from: T[], at: number, more?: number): T | T[] { return more === undefined ? from[at]! : from.slice(at, at + more); }
const numbers = [1, 2, 3, 4];
console.log(pick(numbers, 1) + 1, pick(numbers, 1, 2).length, pick(["x", "y"], 1).toUpperCase(), pick([a, b], 0).name);

class Shelf<K> {
  keys: K[] = [];
  add<T>(key: K, value: T): T;
  add<T>(key: K, value: T, times: number): T[];
  add<T>(key: K, value: T, times?: number): T | T[] {
    this.keys.push(key);
    if (times === undefined) return value;
    const out: T[] = [];
    for (let i = 0; i < times; i++) out.push(value);
    return out;
  }
}
const shelf = new Shelf<string>();
console.log(shelf.add("k", a) === a, shelf.add("l", 2, 3).join(), shelf.add("m", b, 2)[1] === b, shelf.keys.join());
