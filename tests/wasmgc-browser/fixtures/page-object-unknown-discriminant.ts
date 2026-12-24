// @options: {"interfaceClassArms": true}
// @native-only: the engine model copies a page object into its union arm, and refuses one that is no arm
// A page object typed as a discriminated union whose discriminant is missing or names no arm (a message of a newer sender): JavaScript
// refuses nothing, and a switch over the discriminant reaches its default (SCRIPTC_WASMGC_NO_PAGE_DISCRIMINANT=1: refused where the
// value comes as a page value).
type Msg = { kind: "move"; x: number } | { kind: "size"; x: number; y: number } | { kind: "text"; x: number; text: string };
const page: any = globalThis, js = (text: string): any => page.eval(text);
const read = (m: Msg): string => {
  switch (m.kind) {
    case "move": return `move ${m.x}`;
    case "size": return `size ${m.x + m.y}`;
    case "text": return `text ${m.text}`;
    default: return "other";
  }
};
const from = (text: string): Msg => js(text);
const later = from("({ kind: 'later', x: 1, extra: true })"), bare = from("({ x: 2 })");
console.log(read(later), later.kind === "move", String(later.kind), later.x);
console.log(read(bare), bare.kind === "text", String(bare.kind), bare.x);
const list: Msg[] = js("[{ kind: 'size', x: 1, y: 2 }, { kind: 'none', x: 0 }, { kind: 'text', x: 1, text: 'w' }, {}]");
console.log(list.map(read).join(", "), list.filter((m) => m.kind === "size").length);
page.__take = (m: Msg) => read(m);
console.log(js("[{ kind: 'text', x: 0, text: 'arg' }, { kind: 'x' }].map((m) => __take(m)).join()"));
type Level = { v: 1; n: number } | { v: 2; n: number; m: number };
const level = (l: Level): number => { switch (l.v) { case 1: return l.n; case 2: return l.n + l.m; default: return -1; } };
console.log(level(js("({ v: 3, n: 1 })") as Level), level(js("({ v: 2, n: 1, m: 2 })") as Level), level(js("({ n: 1 })") as Level));
export {};
