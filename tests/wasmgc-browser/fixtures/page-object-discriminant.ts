// @options: {"interfaceClassArms": true}
// A page object typed as a discriminated union is the arm its discriminant names, whatever other arms its fields would fit
// (SCRIPTC_WASMGC_NO_PAGE_DISCRIMINANT=1 lets the first arm whose fields fit take it).
type Shape = { kind: "dot"; at: number } | { kind: "bar"; at: number; to: number };
const page: any = globalThis, js = (text: string): any => page.eval(text);
const shape: Shape = js("({ kind: 'bar', at: 4, to: 9 })");
const span = (s: Shape): string => (s.kind === "bar" ? `${s.at}-${s.to}` : `${s.at}`);
console.log(shape.kind, shape.at, span(shape));

type Msg = { kind: "move"; x: number } | { kind: "size"; x: number; y: number } | { kind: "text"; x: number; text: string };
const read = (m: Msg): string => {
  switch (m.kind) {
    case "move": return `move ${m.x}`;
    case "size": return `size ${m.x + m.y}`;
    case "text": return `text ${m.text}`;
    default: return "other";
  }
};
const from = (text: string): Msg => js(text);
console.log(read(from("({ kind: 'move', x: 1 })")), read(from("({ kind: 'size', x: 1, y: 2 })")), read(from("({ kind: 'text', x: 1, text: 'q' })")));
console.log("extra fields:", read(from("({ kind: 'move', x: 1, y: 2, text: 'no' })")), read(from("({ text: 'last', y: 5, x: 1, kind: 'text' })")));
const list: Msg[] = js("[{ kind: 'size', x: 1, y: 2 }, { kind: 'move', x: 3 }, { kind: 'text', x: 1, text: 'w' }]");
console.log(list.map(read).join(", "));

/* Discriminants that are numbers and booleans, and one an accessor answers. */
type Version = { v: 1; name: string } | { v: 2; name: string; tag: string } | { v: 3; name: string };
const version = (x: Version): string => (x.v === 2 ? x.tag : x.v === 3 ? `three ${x.name}` : `one ${x.name}`);
console.log([js("({ v: 1, name: 'a' })"), js("({ v: 2, name: 'b', tag: 'tb' })"), js("({ v: 3, name: 'c' })")].map((x: any) => version(x as Version)).join());
type Answer = { ok: true; value: number } | { ok: false; value: number; error: string };
const answer = (a: Answer): string => (a.ok ? `${a.value}` : a.error);
console.log(answer(js("({ ok: true, value: 5 })") as Answer), answer(js("({ ok: false, value: 0, error: 'bad' })") as Answer));
console.log(read(js("({ get kind() { return 'text'; }, x: 1, text: 'got' })") as Msg));

/* The union as a field and as an argument the page passes; a compiled object goes the same way. */
interface Holder { id: number; msg: Msg }
const holder: Holder = js("({ id: 1, msg: { kind: 'size', x: 3, y: 4 } })");
console.log(read(holder.msg));
page.__read = (m: Msg) => read(m);
console.log(js("[{ kind: 'text', x: 0, text: 'arg' }, { kind: 'move', x: 7 }].map((m) => __read(m)).join()"));
const own: any = { kind: "size", x: 10, y: 20 };
console.log(read(own as Msg), read({ kind: "text", x: 1, text: "typed" }));
export {};
