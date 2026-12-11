// A conditional type over a class's own type parameter stays open inside the class: the names of the options that hold a V.
interface Options { wrap?: boolean; size?: number; font?: string; tabs?: number }
type NameOf0<V> = { [K in keyof Options]: Options[K] extends V | undefined ? K : never }[keyof Options];
type NameOf<V> = NonNullable<NameOf0<V>>;
abstract class Simple<K extends number, V> {
  readonly id: K; readonly name: NameOf<V>; readonly initial: V;
  constructor(id: K, name: NameOf<V>, initial: V) { this.id = id; this.name = name; this.initial = initial; }
  abstract validate(input: unknown): V;
  read(from: Options): V { return this.validate((from as any)[this.name]); }
}
class Flag<K extends number> extends Simple<K, boolean> { validate(input: unknown): boolean { return input === undefined ? this.initial : Boolean(input); } }
class Count<K extends number> extends Simple<K, number> { validate(input: unknown): number { return typeof input === "number" ? input : this.initial; } }
const all = [new Flag(1, "wrap", true), new Count(2, "size", 12), new Count(3, "tabs", 4)];
for (const option of all) console.log(option.id, option.name.toUpperCase(), option.read({ wrap: false, size: 14 }));
