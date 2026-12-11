// Destructuring, await, logical operators, for...in and spreads over types without a typed form.
const t = (n: string, f: () => unknown) => { try { console.log(n, f()); } catch (e) { console.log(n, "threw", String(e)); } };
// destructuring
t("cause", () => { const error: any = new Error("m", { cause: 4 }); if (error instanceof Error) { const { name, message, cause } = error; return name + message + cause; } return ""; });
type Pref = { top: number; left?: string } | { top: string; right: number };
function pref(n: number): Pref { return n ? { top: 5, left: "l" } : { top: "t", right: 2 }; }
t("union", () => { const { top } = pref(0); const { top: second } = pref(1); return `${top} ${second}`; });
// await
async function first(list: (Promise<null | string> | undefined)[]): Promise<string> { for (const p of list) { const r = await p; if (typeof r === "string") return r; } return "none"; }
first([undefined, Promise.resolve(null), Promise.resolve("got")]).then((r) => console.log("awaited", r));
// logical
interface Hover { range?: number; contents: string[] }
function valid(h: Hover) { const a = typeof h.range !== "undefined"; const b = typeof h.contents !== "undefined" && h.contents && h.contents.length > 0; return a && b; }
t("valid", () => [valid({ range: 1, contents: ["a"] }), valid({ contents: [] })].join());
class Def { kind = "def"; run() { return "default"; } }
interface Delegate { run(): string }
t("??", () => { const o: { d?: Delegate } = { d: undefined }; const d = o.d ?? new Def(); return d.run(); });
// for-in
interface Schema { [path: string]: { type: string } }
t("for-in", () => { const s = { a: { type: "x" }, b: { type: "y" } } as Schema | { type: string }; let out = ""; if (!("type" in s)) for (const key in s) { if (Object.hasOwnProperty.call(s, key)) out += key + s[key].type; } return out; });
// conditional spread
interface Opts { target: string; style?: number; text?: string }
function resolve(options: (() => Omit<Opts, "target">) | Omit<Opts, "target">): Opts { const r: Opts = { ...typeof options === "function" ? options() : options, target: "T" }; if (r.style === 1) r.target += "!"; return r; }
t("spread", () => JSON.stringify([resolve({ style: 1, text: "a" }), resolve(() => ({ text: "b" }))]));
