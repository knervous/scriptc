// Instances made through untyped code (a service container) show no flow into an interface: the base class that
// implements it stands for the classes below it, unless one of those has a member the interface only may have.
interface IService { readonly id: string; open(name: string): string; hint?(): string }
abstract class Base implements IService {
  abstract readonly id: string;
  open(name: string): string { return this.id + this.real(name); }
  protected abstract real(name: string): string;
}
class Standalone extends Base {
  readonly id = "s:"; active: string | null = null;
  protected real(name: string): string { return name.toUpperCase(); }
  setActive(active: string | null): void { this.active = active; }
}
interface IOther { run(): string; note?(): string }
class Plain implements IOther { run(): string { return "plain"; } }
abstract class Noted implements IOther { run(): string { return "noted"; } }
class WithNote extends Noted { note(): string { return "a note"; } }
const made = new Map<string, any>();
function register<T>(key: string, ctor: new () => T): void { made.set(key, new ctor()); }
register<IService>("service", Standalone as any);
register<IOther>("other", WithNote as any);
register<IOther>("plain", Plain as any);
function get<T>(key: string): T { return made.get(key); }
class User {
  private readonly service: IService;
  constructor(service: IService) { this.service = service; }
  go(): string {
    if (this.service instanceof Standalone) { this.service.setActive("x"); return this.service.open("in") + this.service.active; }
    return "no";
  }
}
const service = get<IService>("service");
console.log(service.open("abc"), service.hint === undefined, new User(service).go());
if (!(service instanceof Standalone)) console.log("not"); else { service.setActive("y"); console.log(service.active); }
for (const key of ["other", "plain"]) { const other = get<IOther>(key); console.log(other.run(), other.note ? other.note() : "none"); }
export {};
