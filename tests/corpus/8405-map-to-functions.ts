// `.map()` whose callback makes functions: an update's command list (`names.map((name) => reading(name))`), kept, passed
// on, called in order and compared.
type Msg = { kind: "listed"; names: readonly string[] } | { kind: "read"; name: string } | { kind: "stop" };
interface Scope { readonly live: boolean; own(dispose: () => void): void }
type Cmd<M> = (send: (msg: M) => void, scope: Scope) => void;
interface Next<S, M> { readonly model: S; readonly cmds: readonly Cmd<M>[] }
interface Model { readonly loading: readonly string[] }
const only = <S, M>(model: S): Next<S, M> => ({ model, cmds: [] });
function withCmds<S, M>(model: S, cmds: readonly Cmd<M>[]): Next<S, M> { return { model, cmds }; }
const reading = (name: string): Cmd<Msg> => (send, scope) => { if (scope.live) send({ kind: "read", name }); };

function step(msg: Msg, m: Model): Next<Model, Msg> {
  switch (msg.kind) {
    case "listed": {
      const names = [...new Set(msg.names)].filter((name) => name !== "x");
      return withCmds({ ...m, loading: [...m.loading, ...names] }, names.map((name) => reading(name)));
    }
    case "read": return withCmds({ ...m, loading: m.loading.filter((n) => n !== msg.name) }, [reading("x")]);
    default: return only(m);
  }
}
const disposed: string[] = [];
const scope: Scope = { live: true, own: (dispose) => { dispose(); } };
const next = step({ kind: "listed", names: ["a", "b", "x", "a"] }, { loading: [] });
for (const cmd of next.cmds) cmd((msg) => console.log(JSON.stringify(msg)), scope);
console.log(next.model.loading.join(), next.cmds.length, step({ kind: "stop" }, next.model).cmds.length, step({ kind: "read", name: "a" }, next.model).model.loading.join());

const adders = [1, 10, 100].map((by) => (n: number): number => n + by);
console.log(adders.map((add) => add(1)).join(), adders.reduce((n, add) => add(n), 0), adders.indexOf(adders[1]!));
const undo = ["p", "q"].map((name) => (): void => { disposed.push(name); });
undo.reverse().forEach((run) => scope.own(run));
const maybe = [1, 2].map((n) => n === 1 ? () => "one" : null);
console.log(disposed.join(), maybe.map((f) => f?.() ?? "none").join());
const methods: Record<string, (n: number) => number> = { twice: (n) => n * 2, half: (n) => n / 2 };
console.log(["twice", "half"].map((key) => methods[key]!).map((f) => f(8)).join());
