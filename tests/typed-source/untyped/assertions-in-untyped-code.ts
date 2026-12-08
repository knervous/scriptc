class Door { constructor(name: string) { this.name = name; } name: string; open = false; toString(): string { return "door " + this.name; } }
const door = new Door("a"), doors = [door];
let now = 0;
// Assertions are nothing at run time where the destination is untyped, and void holds whatever is there.
class Box<T> { held: unknown; put(value: unknown): void { this.held = value; } take(use: (value: T) => void): void { use(this.held as T); } }
const none = new Box<void>();
none.put(5);
none.take(() => { now++; });
const read = (loose: any): unknown => loose.n;
console.log(now, read({ n: 1 } as unknown as Door), `${door.open ? door.name : doors} ${[1, 2]}`);
