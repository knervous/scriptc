// What a generic function takes as `IOption<K, V>` and stores in a list of `IOption<number, any>`: the list holds the same objects, with holes.
interface IOption<K extends number, V> { readonly id: K; readonly name: string; readonly defaultValue: V; validate(input: any): V }
class Base<K extends number, V> implements IOption<K, V> {
  readonly id: K; readonly name: string; readonly defaultValue: V;
  constructor(id: K, name: string, defaultValue: V) { this.id = id; this.name = name; this.defaultValue = defaultValue; }
  validate(_input: any): V { return this.defaultValue; }
}
class Size extends Base<number, number> { override validate(input: any): number { return typeof input === "number" ? input : this.defaultValue; } }
class Text extends Base<number, string> { override validate(input: any): string { return String(input); } }
const registry: IOption<number, any>[] = [];
function register<K extends number, V>(option: IOption<K, V>): IOption<K, V> { registry[option.id] = option; return option; }
const size = register(new Size(2, "size", 2)), text = register(new Text(0, "text", "z"));
register({ id: 4, name: "flag", defaultValue: true, validate: (input: any) => !!input });
console.log(registry.length, registry[2] === size, registry[0] === text, registry[1] === undefined);
for (let i = 0; i < registry.length; i++) { const option = registry[i]; if (option) console.log(option.name, option.validate(7), option.defaultValue); }
for (const option of registry) console.log(option ? option.id : "none");
export {};
