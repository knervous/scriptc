// A service asserted to a class its interface doesn't have, and a type parameter that only a conditional result names.
interface Item { label: string; picked?: boolean }
interface Sep { type: "separator"; label?: string }
type Input<T> = T | Sep;
interface Options<T extends Item> { canPickMany?: boolean; onKey?: (n: number) => void; first?: T }
interface Token { readonly cancelled: boolean }
const None: Token = { cancelled: false };
interface Service {
  readonly name: string;
  pick<T extends Item>(picks: Promise<Input<T>[]> | Input<T>[], options?: Options<T> & { canPickMany: true }, token?: Token): Promise<T[] | undefined>;
  pick<T extends Item>(picks: Promise<Input<T>[]> | Input<T>[], options?: Options<T> & { canPickMany: false }, token?: Token): Promise<T | undefined>;
  pick<T extends Item>(picks: Promise<Input<T>[]> | Input<T>[], options?: Options<T>, token?: Token): Promise<T | undefined>;
}
class Controller {
  readonly name = "controller";
  pick<T extends Item, O extends Options<T>>(picks: Promise<Input<T>[]> | Input<T>[], options: Options<T> = {}, token: Token = None): Promise<(O extends { canPickMany: true } ? T[] : T) | undefined> {
    type R = (O extends { canPickMany: true } ? T[] : T) | undefined;
    return new Promise<R>((doResolve, reject) => {
      let resolve = (result: R) => { resolve = doResolve; options.onKey?.(1); doResolve(result); };
      if (token.cancelled) { resolve(undefined); return; }
      let active: T | undefined;
      const disposables = [{ dispose() { active = undefined; } }];
      Promise.all([picks, options.first]).then(([list, first]) => {
        const items = (list as Input<T>[]).filter((p): p is T => (p as Sep).type !== "separator");
        active = first ?? items[0];
        if (options.canPickMany) resolve(items.slice() as R); else resolve(active as R);
        for (const d of disposables) d.dispose();
      }, reject);
    });
  }
}
class Scoped extends Controller { }
class Standalone implements Service {
  readonly name = "standalone";
  private get active(): Service { return new Scoped() as unknown as Service; }
  pick<T extends Item, O extends Options<T>>(picks: Promise<Input<T>[]> | Input<T>[], options?: O, token: Token = None): Promise<(O extends { canPickMany: true } ? T[] : T) | undefined> {
    return (this.active as unknown as Controller).pick(picks, options, token);
  }
}
interface File extends Item { path: string }
async function main(): Promise<void> {
  const s: Service = new Standalone();
  const one = await s.pick([{ label: "a" }, { type: "separator" }, { label: "b" }], { canPickMany: false });
  const many = await s.pick<File>(Promise.resolve([{ label: "a", path: "/a" }, { label: "b", path: "/b" }]), { canPickMany: true, onKey: (n) => console.log("key", n) });
  const none = await s.pick([{ label: "x", n: 1 }], { canPickMany: false }, { cancelled: true });
  const first = await new Standalone().pick([{ label: "x", n: 1 }], { first: { label: "y", n: 2 } });
  console.log(one?.label, many?.map((f) => f.path).join(), none, first?.n, s.name);
}
main();
export {};
