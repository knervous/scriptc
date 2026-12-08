// A generic class whose body makes an instantiation over its own type parameter (`new Emitter<T[]>()`): outside that body the
// type names no instantiation, and it must not take the place of the ones the program calls through the interface.
interface Closable { close(): void }
class Emitter<T> {
  heard: T[] = [];
  fire(value: T): void { this.heard.push(value); }
  close(): void { console.log("emitter", this.heard.length); }
}
const open = new Set<Closable>();
function keep<T extends Closable>(o: T): T { open.add(o); return o; }

class List<T> {
  readonly changed = keep(new Emitter<T[]>());
  private readonly items: T[] = [];
  add(item: T): this { this.items.push(item); this.changed.fire(this.items); return this; }
  close(): void { console.log("list", this.items.length); }
}

abstract class Counted {
  abstract close(): void;
  count = 0;
}
function closeCounted(c: Counted | undefined): void { if (c) keep(c).count++; }

keep(new List<number>().add(1).add(2));
keep(new Emitter<string>()).fire("a");
closeCounted(undefined);
for (const c of open) c.close();
