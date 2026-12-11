// `register: <any>register` in a literal of the API's type: the inner Provider has a member that the API's lacks.
export {};
interface Model { text: string; size(): number }
interface Provider { _debugName: string; triggers?: string[]; provide(model: Model, at: number): { items: string[] } | undefined }
class Words implements Provider {
  _debugName = "words";
  provide(model: Model, at: number): { items: string[] } { return { items: [model.text.slice(0, at)] }; }
}
class Registry<T> {
  private readonly entries: { selector: string; provider: T }[] = [];
  register(selector: string, provider: T): () => void {
    const entry = { selector, provider };
    this.entries.push(entry);
    return () => { this.entries.splice(this.entries.indexOf(entry), 1); };
  }
  all(): T[] { return this.entries.map((entry) => entry.provider); }
}
class Text implements Model { text = "hello"; size(): number { return this.text.length; } }
const registry = new Registry<Provider>();
function register(selector: string, provider: Provider): () => void { return registry.register(selector, provider); }
function size(model: Model): number { return model.size(); }

interface ApiModel { text: string }
interface ApiProvider { triggers?: string[]; provide(model: ApiModel, at: number): { items: string[] } | undefined }
interface Api { register(selector: string, provider: ApiProvider): () => void; size(model: ApiModel): number }
const api: Api = { register: register as any, size: size as any };

const model = new Text(), seen: ApiModel[] = [];
registry.register("words", new Words());
const remove = api.register("own", { triggers: ["."], provide: (given, at) => { seen.push(given); return { items: [given.text.toUpperCase(), String(at)] }; } });
api.register("none", { provide: () => undefined });
const show = () => registry.all().map((provider) => `${provider._debugName} ${provider.triggers?.join()} ${provider.provide(model, 2)?.items.join()}`).join(" | ");
console.log(show());
remove();
console.log(show(), api.size(model), seen.length, seen[0] === model);
class History {
  names: Set<string> = new Set<string>();
  load(raw: string | undefined): number {
    let result: [] | undefined;
    if (raw) try { result = JSON.parse(raw); } catch { }
    this.names = new Set(result || []);
    return this.names.size;
  }
}
const history = new History();
console.log(history.load(undefined), history.load('["a","b"]'), [...history.names].join(), history.load("{"));
