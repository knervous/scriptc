// A generic call whose argument holds `new Map()`: the result's type says which Map it is.
interface Next<Model, Msg> { readonly model: Model; readonly cmds: readonly ((send: (msg: Msg) => void) => void)[] }
function only<Model, Msg>(model: Model): Next<Model, Msg> { return { model, cmds: [] }; }
interface Model { readonly query: string; readonly open: ReadonlySet<string>; readonly limits: ReadonlyMap<string, number> }
type Msg = { readonly kind: "more"; readonly list: string } | { readonly kind: "query"; readonly query: string };
interface Spec<M, T> { readonly init: Next<M, T>; readonly update: (msg: T, model: M) => Next<M, T> }
interface Widget<P, M, T> { readonly make: (props: P) => Spec<M, T> }
const update = (msg: Msg, m: Model): Next<Model, Msg> => {
  if (msg.kind === "query") return only({ ...m, query: msg.query });
  return only({ ...m, limits: new Map(m.limits).set(msg.list, (m.limits.get(msg.list) ?? 10) + 10) });
};
const widget: Widget<{ start: string }, Model, Msg> = {
  make: (props) => ({ init: only({ query: props.start, open: new Set(["objects"]), limits: new Map() }), update }),
};
const spec = widget.make({ start: "q" });
let m = spec.init.model;
m = spec.update({ kind: "more", list: "a" }, m).model;
m = spec.update({ kind: "more", list: "a" }, m).model;
m = spec.update({ kind: "query", query: "z" }, m).model;
console.log(m.query, m.open.has("objects"), m.limits.get("a"), m.limits.size, spec.init.model.limits.size);
