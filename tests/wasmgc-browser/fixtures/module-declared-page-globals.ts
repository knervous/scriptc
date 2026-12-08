// @native-only: the engine model has no conversion from a page function to a typed one
// A page global a module declares for itself (`declare const`, `declare function`): read and called on the page, a method with its own `this`.
// One the page lacks throws JavaScript's ReferenceError before any argument runs.
const page = globalThis as any;
page.pageCount = 4; page.pageName = "n"; page.pageAdd = (a: number, b: number) => a + b; page.pageLog = (a: any, b: any) => { console.log("log", a, b); };
page.pageLib = new URLSearchParams("a=10");
export {};
declare const pageCount: number, pageName: string;
declare function pageAdd(a: number, b: number): number;
declare function pageLog(...a: any[]): void;
declare const pageLib: { size: number; get(key: string): string | null };
console.log(pageCount + 1, pageName.length, pageAdd(2, 3), pageLib.size, pageLib.get("a"));
if (typeof pageLog === "function") pageLog("a", 1);
const add = pageAdd;
console.log(add(1, 1), typeof pageCount, typeof pageAdd, typeof pageLib);
declare function missing(n: number): number;
declare const gone: number;
declare const lib: { f(): void };
let ran = false;
const arg = (): number => { ran = true; return 1; };
for (const attempt of [() => { missing(arg()); }, () => { console.log(gone + 1); }, () => { lib.f(); }]) {
  try { attempt(); } catch (e) { console.log((e as Error).name, (e as Error).message, ran); }
}
